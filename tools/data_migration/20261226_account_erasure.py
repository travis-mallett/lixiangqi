#!/usr/bin/env python3
"""Finish cleanup for accounts with a completed deletion during a maintenance pause."""

import argparse
from copy import deepcopy
from datetime import datetime
import hashlib
import json
import os
from pathlib import Path
import sys

import bson
from pymongo import MongoClient, ReadPreference, WriteConcern
from pymongo.read_concern import ReadConcern

if __package__:
    from . import protected_snapshot as backup
else:
    import protected_snapshot as backup

PURPOSE = "account-erasure"
COLLECTIONS = ("user4", "msg_msg", "msg_thread", "msg_group", "msg_organization",
               "notify", "ugc_attachment", "title_request", "clas_invite", "clas_login",
               "clas_clas", "clas_student", "note", "security")
BANNABLE = {"boost", "engine", "troll", "alt"}
MARKS = BANNABLE | {"isolate", "reportban", "rankban", "arenaban", "prizeban"}
PAYLOAD = ("history", "attachments", "card", "reply", "pinnedAt", "editedAt", "reactions",
           "requestDigest", "welcomeUser", "deliveryTo", "dispatchTo", "dispatchAt", "forwarded")
require = backup.require


def deleted_accounts(users):
    deleted, full = {}, set()
    for row in users.find({"deletedAt": {"$exists": True}},
                          {"deletedAt": 1, "enabled": 1, "delete": 1, "marks": 1, "createdAt": 1}):
        user = row["_id"]
        require(isinstance(user, str) and user and "." not in user and not user.startswith("$")
                and isinstance(row["deletedAt"], datetime) and isinstance(row.get("createdAt"), datetime)
                and row.get("enabled", False) is False and "delete" not in row,
                "Ambiguous deletion state")
        marks = row.get("marks", [])
        require(isinstance(marks, list) and all(m in MARKS for m in marks), "Unrecognized moderation marks")
        deleted[user] = row["deletedAt"]
        if BANNABLE.isdisjoint(marks):
            full.add(user)
    return deleted, full


def discard(doc, *keys):
    for key in keys:
        doc.pop(key, None)


def advance(doc, field):
    n = doc.get(field, 0)
    require(type(n) is int and 0 <= n < 2**31 - 1, "Unexpected record version")
    doc[field] = n + 1


def redact(last, deleted):
    if last and last.get("user") in deleted:
        last.update(text="", read=True, deleted=True)


def previews(row, field, deleted):
    for owner, last in list(row.get(field, {}).items()):
        if owner in deleted:
            del row[field][owner]
        else:
            redact(last, deleted)


def clean_message(doc, row, deleted):
    author = doc.get("user")
    if (author == "lichess" and doc.get("tid") == "~" + "0" * 32
            and isinstance(doc["_id"], str) and doc["_id"].startswith("welcome:")):
        parts = doc["_id"].split(":")
        if len(parts) == 3 and parts[1] in deleted:
            author = parts[1]
    if author in deleted:
        row["text"] = ""
        row.setdefault("deletedAt", deleted[author])
        discard(row, *PAYLOAD)
    else:
        if row.get("reply", {}).get("user") in deleted:
            discard(row, "reply")
        if row.get("deliveryTo") in deleted:
            discard(row, "deliveryTo")
        for holder, field in ((row, "reactions"), (row.get("card", {}).get("poll", {}), "votes")):
            if field in holder:
                holder[field] = [x for x in holder[field] if x["user"] not in deleted]
    if row != doc:
        advance(row, "revision")


def clean_thread(row, deleted):
    participants = row["users"]
    require(isinstance(participants, list) and len(participants) == 2
            and all(isinstance(u, str) for u in participants), "Invalid direct thread")
    for user in participants:
        if user in deleted:
            if user not in row.setdefault("del", []):
                row["del"].append(user)
            discard(row, "notifyAt", "notifyId")
    if row.get("maskFor") in deleted:
        discard(row, "maskFor", "maskWith")
    for field in ("lastMsg", "maskWith"):
        redact(row.get(field), deleted)
    previews(row, "preview", deleted)


def clean_group(doc, row, deleted):
    for field in ("users", "admins", "hidden", "requests", "blocked", "removed"):
        if field in doc:
            ids = doc[field]
            require(isinstance(ids, list) and all(isinstance(u, str) for u in ids), "Invalid group role")
            row[field] = [u for u in ids if u not in deleted]
    require(set(doc["admins"]) <= set(doc["users"]), "Inconsistent group administrators")
    if doc["admins"] and not row["admins"]:
        row["admins"] = row["users"][:1]
    for owner in list(row.get("suspended", {})):
        if owner in deleted:
            del row["suspended"][owner]
    previews(row, "previews", deleted)
    if row != doc:
        advance(row, "version")


def transform(name, doc, deleted, full):
    """Return the identical original, a changed row, or None for a targeted removal."""
    if name == "ugc_attachment":
        if doc.get("owner") in deleted and doc.get("state") != "restricted":
            require(type(doc.get("hold", False)) is bool, "Unrecognized attachment hold")
            if not doc.get("hold"):
                return None
        return doc
    if name == "title_request" and doc.get("userId") in deleted:
        for tag in ("idDocument", "selfie"):
            image = doc.get(tag)
            require(image is None or (isinstance(image, dict) and isinstance(image.get("bytes"), bytes)),
                    "Complete title document conversion first")
        return None
    if name in ("clas_student", "clas_invite") and doc.get("userId") in deleted:
        return None
    if name == "security" and doc.get("user") in full:
        return None
    if name == "note" and (doc.get("to") in full or (doc.get("mod") is False and
                          (doc.get("from") in deleted or doc.get("to") in deleted))):
        return None
    if name == "msg_organization" and doc.get("owner") in deleted:
        return None
    if name == "notify":
        content = doc.get("content", {})
        if doc.get("notifies") in deleted or (content.get("type") == "privateMessage"
                                             and content.get("user") in deleted):
            return None
    if name == "user4" and doc["_id"] not in deleted:
        return doc
    if name not in ("user4", "msg_msg", "msg_thread", "msg_group", "clas_login", "clas_clas"):
        return doc
    row = deepcopy(doc)
    if name == "user4":
        if row["_id"] in full:
            discard(row, "email", "prevEmail", "verbatimEmail")
        discard(row, "picture", "pendingPicture")
    elif name == "msg_msg":
        clean_message(doc, row, deleted)
    elif name == "msg_thread":
        clean_thread(row, deleted)
    elif name == "msg_group":
        clean_group(doc, row, deleted)
    elif name == "clas_login":
        row["codes"] = [c for c in row["codes"] if c["user"] not in deleted]
    elif name == "clas_clas":
        if row.get("created", {}).get("by") in deleted:
            row["created"]["by"] = "ghost"
        if "teachers" in row:
            row["teachers"] = [u for u in row["teachers"] if u not in deleted]
        if "teacherInvites" in row:
            row["teacherInvites"] = [t for t in row["teacherInvites"] if t["userId"] not in deleted]
    return doc if row == doc else row

class Conversion:
    def __init__(self, database):
        self.db = database.with_options(
            read_preference=ReadPreference.PRIMARY, read_concern=ReadConcern("majority"),
            write_concern=WriteConcern(w="majority", j=True)
        )

    def identities(self):
        found = {}
        for info in self.db.list_collections(filter={"name": {"$in": list(COLLECTIONS)}}):
            require(info["type"] == "collection" and "uuid" in info["info"], "Unexpected source type")
            found[info["name"]] = info["info"]["uuid"].hex()
        require("user4" in found, "Missing source accounts")
        return {name: found[name] for name in COLLECTIONS if name in found}

    def source(self):
        for name in self.identities():
            yield from backup.collection_entries(self.db[name])

    def preview(self):
        deleted, full = deleted_accounts(self.db.user4)
        collections = self.identities()
        counts = {name: {"original": 0, "update": 0, "remove": 0} for name in collections}
        plan = {"collections": collections, "deleted": len(deleted), "full": len(full),
                "counts": counts, "before": backup.fingerprint(self.source())}

        def expected(name, raw):
            counts[name]["original"] += 1
            doc = bson.decode(raw)
            row = transform(name, doc, deleted, full)
            if row is doc:
                return raw
            require(bson.encode(doc) == raw, "Unexpected BSON encoding")
            if row is None:
                counts[name]["remove"] += 1
                return None
            counts[name]["update"] += 1
            return bson.encode(row)

        def contents():
            for name in collections:
                yield from backup.collection_entries(self.db[name], lambda raw: expected(name, raw))

        plan["after"] = backup.fingerprint(contents())
        plan["confirmation"] = hashlib.sha256(json.dumps(plan, sort_keys=True).encode()).hexdigest()
        return plan

    def apply(self, confirmation, root, key):
        plan = self.preview()
        require(confirmation == plan["confirmation"], "Repeat preview on the offline source")
        if plan["before"] == plan["after"]:
            print("No changes required.")
            return None
        folder = backup.create(root, key, PURPOSE, plan, self.source)
        print("Verified intact original backup:", folder, flush=True)
        require(self.preview() == plan, "Source changed after backup")
        deleted, full = deleted_accounts(self.db.user4)
        for name, count in plan["counts"].items():
            if not (count["update"] or count["remove"]):
                continue
            self.apply_collection(name, count, deleted, full)
        self.verify(folder, key)
        return folder

    def apply_collection(self, name, count, deleted, full):
        coll = self.db[name]
        updated = removed = 0
        with coll.find({}, sort=[("_id", 1)], batch_size=8) as cursor:
            for doc in cursor:
                row = transform(name, doc, deleted, full)
                if row is doc:
                    continue
                selector = {"_id": doc["_id"], "$expr": {"$eq": ["$$ROOT", {"$literal": doc}]}}
                if row is None:
                    result = coll.delete_one(selector)
                    require(result.deleted_count == 1, "Source changed during removal")
                    removed += 1
                else:
                    result = coll.replace_one(selector, row)
                    require(result.modified_count == 1, "Source changed during update")
                    updated += 1
        require(updated == count["update"] and removed == count["remove"], "Unexpected count")
        print(name, "updated", updated, "removed", removed, flush=True)

    def verify(self, folder, key):
        plan = backup.inspect(folder, key, PURPOSE)
        require(self.identities() == plan["collections"], "Source collections changed")
        current = self.preview()
        require(current["before"] == current["after"] == plan["after"], "Unexpected data or index change")
        require(current["deleted"] == plan["deleted"] and current["full"] == plan["full"],
                "Account scope changed")
        print("Verified all original and expected collection fingerprints and a no-op repeat preview.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("preview", "apply", "verify", "extract"))
    parser.add_argument("--backup-root", type=Path)
    parser.add_argument("--backup", type=Path)
    parser.add_argument("--key-file", type=Path)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--confirm")
    parser.add_argument("--offline", action="store_true")
    args = parser.parse_args()
    os.umask(0o077)
    if args.mode == "extract":
        require(args.backup and args.key_file and args.out, "Specify backup, key file and a new recovery path")
        backup.inspect(args.backup, args.key_file, PURPOSE, args.out)
        return
    with MongoClient(os.environ["MONGODB_URI"]) as client:
        conversion = Conversion(client.get_default_database())
        if args.mode == "preview":
            print(json.dumps(conversion.preview(), sort_keys=True))
        elif args.mode == "apply":
            require(args.offline and args.backup_root and args.key_file and args.confirm,
                    "Specify --offline, --backup-root, --key-file and --confirm")
            conversion.apply(args.confirm, args.backup_root, args.key_file)
        else:
            require(args.backup and args.key_file, "Specify backup and key file")
            conversion.verify(args.backup, args.key_file)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # Driver exceptions can contain the failing record or connection details.
        sys.exit(f"Stopped ({type(exc).__name__}). Keep writers offline and follow the recovery guide.")
