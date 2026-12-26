#!/usr/bin/env python3
"""Suspend existing Kid Mode group memberships during a maintenance pause."""

import argparse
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

COLLECTION = "msg_group"
PURPOSE = "group-membership"
require = backup.require


def position(ids, user):
    return ids.index(user) if user in ids else -1


def changes(doc, kids):
    users, admins, requests = doc["users"], doc["admins"], doc.get("requests", [])
    for ids in (users, admins, requests):
        require(isinstance(ids, list) and all(isinstance(i, str) and i for i in ids)
                and len(set(ids)) == len(ids), "Unexpected group roles")
    require(set(admins).issubset(users), "A group administrator is missing from the roster")
    affected = kids.intersection(users + requests)
    if not affected:
        return {}
    version = doc.get("version", 0)
    require(type(version) is int and 0 <= version < 2**31 - 1, "Unexpected version")
    remaining = [u for u in users if u not in affected]
    inactive = dict(doc.get("suspended", {}))
    for user in sorted(affected):
        inactive[user] = {
            "version": version, "member": position(users, user), "admin": position(admins, user),
            "request": position(requests, user), "soleAdmin": admins == [user],
        }
    return {
        "users": remaining,
        "admins": [u for u in admins if u in remaining] or remaining[:1],
        "requests": [u for u in requests if u not in affected],
        "suspended": inactive,
        "version": version + 1,
    }


class Conversion:
    def __init__(self, database):
        self.db = database.with_options(
            read_preference=ReadPreference.PRIMARY, read_concern=ReadConcern("majority"),
            write_concern=WriteConcern(w="majority", j=True)
        )
        self.groups = self.db[COLLECTION]

    def identity(self, name):
        row = next(self.db.list_collections(filter={"name": name}), None)
        require(row and row["type"] == "collection" and "uuid" in row["info"], "Check the collection")
        return row["info"]["uuid"].hex()

    def source(self):
        return backup.collection_entries(self.groups)

    def children(self):
        return {u["_id"] for u in self.db.user4.find({"kid": True}, {"_id": 1})}

    def preview(self):
        kids = self.children()
        plan = {
            "collection": self.identity(COLLECTION),
            "accounts": self.identity("user4"),
            "modes": hashlib.sha256(bson.encode({"ids": sorted(kids)})).hexdigest(),
            "total": 0, "affected": 0,
            "before": backup.fingerprint(self.source()),
        }

        def expected(raw):
            doc = bson.decode(raw)
            plan["total"] += 1
            fields = changes(doc, kids)
            if not fields:
                return raw
            require(bson.encode(doc) == raw, "Unexpected group encoding")
            plan["affected"] += 1
            return bson.encode({**doc, **fields})

        plan["after"] = backup.fingerprint(backup.collection_entries(self.groups, expected))
        plan["confirmation"] = hashlib.sha256(json.dumps(plan, sort_keys=True).encode()).hexdigest()
        return plan

    def apply(self, confirmation, root, key):
        plan = self.preview()
        require(confirmation == plan["confirmation"], "Source or plan changed, repeat preview")
        if not plan["affected"]:
            require(plan["before"] == plan["after"], "Unstable source")
            print("No active memberships to suspend.")
            return None
        folder = backup.create(root, key, PURPOSE, plan, self.source)
        print("Verified original backup:", folder, flush=True)
        kids = self.children()
        require(self.preview() == plan, "Source changed after backup, stop all writers")
        count = 0
        with self.groups.find({}, sort=[("_id", 1)]) as groups:
            for doc in groups:
                fields = changes(doc, kids)
                if fields:
                    selector = {"_id": doc["_id"], "$expr": {"$eq": ["$$ROOT", {"$literal": doc}]}}
                    result = self.groups.update_one(selector, {"$set": fields})
                    require(result.modified_count == 1, "Group changed after preview")
                    count += 1
        require(count == plan["affected"], "Unexpected update count")
        self.verify(folder, key)
        return folder

    def verify(self, folder, key):
        plan = backup.inspect(folder, key, PURPOSE)
        current = self.preview()
        for field in ("collection", "accounts", "modes", "total", "after"):
            require(current[field] == plan[field], "Unexpected account, record or index change")
        require(current["affected"] == 0 and current["before"] == plan["after"], "Unexpected active roles")
        print("Verified", plan["total"], "groups and all retained fields")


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
