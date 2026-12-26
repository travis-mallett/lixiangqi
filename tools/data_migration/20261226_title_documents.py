#!/usr/bin/env python3
"""Offline conversion of title pictures and reconciliation of Picfit originals and derivatives."""

from __future__ import annotations

import argparse
import base64
from datetime import datetime, timedelta, timezone
import hashlib
from io import BytesIO
import json
import os
from pathlib import Path
import re
import sys

import bson
from PIL import Image, ImageOps
from pymongo import MongoClient
from redis import Redis

if __package__:
    from . import protected_snapshot as backup
else:
    import protected_snapshot as backup

require = backup.require
PURPOSE = "title-documents"
TAGS = ("idDocument", "selfie")
ORIGINAL = re.compile(r"[-_a-zA-Z0-9]{12}\.(?:jpg|webp|png)")
TITLE = re.compile(r"(?i)^title(?:-request(?:\.(?:idDocument|selfie))?)?:.+$")
CHILD = re.compile(r"[0-9a-f]{32}")
PREFIX = "picfit:"
LIMIT = 6 * 1024 * 1024


def check_file(path):
    require(path.resolve(strict=True) == path and path.is_file() and path.stat().st_nlink == 1,
            "Expected a regular, unlinked file inside the volume")


def original(path):
    check_file(path)
    require(ORIGINAL.fullmatch(path.name) and 0 < path.stat().st_size <= LIMIT, "Invalid original size or name")
    data = path.read_bytes()
    key = base64.urlsafe_b64encode(hashlib.sha256(data).digest()).decode()[:12]
    require(key == path.stem, "Original does not match its content ID")
    return data


def normalize(raw):
    with Image.open(BytesIO(raw), formats=("JPEG", "PNG", "WEBP")) as source:
        w, h = source.size
        require(max(w, h) <= 12000 and w * h <= 32000000, "Picture exceeds pixel bounds")
        oriented = ImageOps.exif_transpose(source).convert("RGBA")
        oriented.thumbnail((4096, 4096))
        canvas = Image.new("RGB", oriented.size, "white")
        canvas.paste(oriented, mask=oriented.getchannel("A"))
        output = BytesIO()
        canvas.save(output, "JPEG", quality=90)
        data = output.getvalue()
        require(0 < len(data) <= LIMIT, "Normalized picture exceeds storage limit")
        return data


def parent(name):
    # Picfit's cascade index uses the MD5 of the exact original file name.
    return PREFIX + hashlib.md5(name.encode(), usedforsecurity=False).hexdigest() + ":children"


def filenames(root):
    require(root.is_dir() and root.resolve(strict=True) == root, "Invalid Picfit volume layout")
    for file in sorted(root.iterdir()):
        check_file(file)
        yield file.name


def submitted_at(doc):
    at = doc["history"][0]["at"]
    require(isinstance(at, datetime), "Missing request timestamp")
    return at


def references(row):
    refs = row.get("refs", [])
    require(isinstance(refs, list) and all(isinstance(r, str) for r in refs), "Invalid Picfit references")
    for ref in refs:
        require(not ref.lower().startswith(("title:", "title-request")) or TITLE.fullmatch(ref),
                "Review unexpected title reference")
    return refs


class Reconciliation:
    def __init__(self, db, redis, volume):
        require(volume.is_absolute() and volume.resolve(strict=True) == volume, "Use the absolute mounted volume")
        require({"title_request", "picfit_image"} <= set(db.list_collection_names()), "Missing source collections")
        require(redis.connection_pool.connection_kwargs.get("db", 0) == 3, "Expected the Picfit Redis database 3")
        redis.ping()
        self.requests, self.images = db.title_request, db.picfit_image
        self.redis, self.volume = redis, volume
        self.originals, self.cache = volume / "originals", volume / "cache"
        self.changes = {}
        self.detach = {}
        self.remove = set()
        self.keys, self.derivatives = set(), set()
        self.counts = {}

    def candidates(self):
        # Missing metadata alone never authorizes the removal of user content.
        for name in filenames(self.originals):
            if not ORIGINAL.fullmatch(name) or self.images.find_one({"_id": name}, {"_id": 1}):
                continue
            if self.requests.find_one({"$or": [{tag: name} for tag in TAGS]}, {"_id": 1}):
                continue
            yield hashlib.sha256(original(self.originals / name)).hexdigest() + "  " + name

    def plan(self, at, approved):
        require(not self.counts, "Use a fresh inspection for each run")
        cutoff = at - timedelta(days=31)
        linked = set()
        moved = expired = 0
        for doc in self.requests.find({}, {"history": {"$slice": 1}, "idDocument": 1, "selfie": 1}, batch_size=8):
            fields = {}
            for tag in TAGS:
                if tag not in doc:
                    continue
                value = doc[tag]
                if isinstance(value, dict):
                    require(isinstance(value.get("at"), datetime) and isinstance(value.get("bytes"), bytes)
                            and value["bytes"].startswith(b"\xff\xd8") and len(value["bytes"]) <= LIMIT,
                            "Malformed private image")
                    continue
                require(isinstance(value, str) and ORIGINAL.fullmatch(value), "Review malformed request link")
                linked.add(value)
                old = submitted_at(doc) < cutoff
                if old:
                    expired += 1
                else:
                    moved += 1
                fields[tag] = (value, old)
            if fields:
                self.changes[doc["_id"]] = fields

        shared = 0
        for row in self.images.find({}, {"refs": 1}, batch_size=200):
            refs = references(row)
            others = [ref for ref in refs if not TITLE.match(ref)]
            if others == refs and row["_id"] not in linked:
                continue
            name = row["_id"]
            require(isinstance(name, str) and ORIGINAL.fullmatch(name), "Unexpected legacy document name")
            if others:
                shared += 1
                self.detach[name] = (refs, others)
            else:
                self.remove.add(name)
        self.remove.update(linked.difference(self.detach))
        unclassified = 0
        pending = set(approved)
        for line in self.candidates():
            if line in pending:
                self.remove.add(line.split("  ")[1])
                pending.remove(line)
            else:
                unclassified += 1
        require(not pending, "Approval contains unknown, changed, active or malformed entries")
        for name in self.remove:
            path = self.originals / name
            if path.exists():
                original(path)
        self.plan_cache()
        self.counts = dict(convert=moved, expired=expired, shared_preserved=shared,
                           reviewed_orphans=len(approved), unclassified_preserved=unclassified,
                           retire=len(self.remove), derivatives=len(self.derivatives), redis_keys=len(self.keys))
        before = backup.fingerprint(self.source())
        after = backup.fingerprint(self.source(expected=True))
        plan = dict(counts=self.counts, before=before, after=after, as_of=at.isoformat())
        plan["confirmation"] = hashlib.sha256(json.dumps(plan, sort_keys=True).encode()).hexdigest()
        return plan

    def plan_cache(self):
        affected = {parent(name) for name in self.remove}
        children = set()
        for key in affected:
            if self.redis.exists(key):
                self.keys.add(key)
                for member in self.redis.smembers(key):
                    child = member.decode("ascii")
                    require(CHILD.fullmatch(child), "Unexpected Picfit child key")
                    children.add(child)
        if not children:
            return
        for raw in self.redis.scan_iter(match=PREFIX + "*:children"):
            if raw.decode() not in affected:
                require(not any(c.decode() in children for c in self.redis.smembers(raw)),
                        "Derivative also used by retained media")
        for child in children:
            key = PREFIX + child
            value = self.redis.get(key)
            if value is not None:
                require(re.fullmatch(r"[0-9a-f]{32}\.(?:png|jpe?g|webp)", value.decode())
                        and value.decode().split(".")[0] == child, "Unexpected derivative path")
                self.keys.add(key)
        for name in filenames(self.cache):
            if name.partition(".")[0] in children:
                require(re.fullmatch(r"[0-9a-f]{32}\.(?:png|jpe?g|webp)", name), "Review derivative layout")
                self.derivatives.add(name)

    def convert(self, doc):
        for tag, (name, old) in self.changes[doc["_id"]].items():
            require(doc[tag] == name, "Request changed")
            if old:
                del doc[tag]
            else:
                doc[tag] = {"at": submitted_at(doc), "bytes": normalize(original(self.originals / name))}
        return doc

    def expected_request(self, raw):
        doc = bson.decode(raw)
        return bson.encode(self.convert(doc)) if doc["_id"] in self.changes else raw

    def expected_image(self, raw):
        row = bson.decode(raw)
        if row["_id"] in self.remove:
            return None
        if row["_id"] in self.detach:
            row["refs"] = self.detach[row["_id"]][1]
            return bson.encode(row)
        return raw

    def source(self, expected=False):
        yield from backup.collection_entries(self.requests, self.expected_request if expected else None)
        yield from backup.collection_entries(self.images, self.expected_image if expected else None)
        for root, excluded in ((self.originals, self.remove), (self.cache, self.derivatives)):
            for name in filenames(root):
                if not (expected and name in excluded):
                    yield from backup.file_entries(root / name, f"images/{root.name}/{name}")
        yield "picfit-redis.bson", b""
        for key in sorted(set(self.redis.scan_iter(match=PREFIX + "*"))):
            if expected and key.decode() in self.keys:
                continue
            raw = self.redis.dump(key)
            require(raw is not None and len(raw) <= 32 * backup.BLOCK, "Redis key changed or exceeds backup bound")
            yield "picfit-redis.bson", bson.encode({"key": key, "dump": raw, "expires": self.redis.pexpiretime(key)})

    def apply(self, plan, confirmation, root, key):
        require(plan["confirmation"] == confirmation and plan["counts"] == self.counts, "Re-run preview")
        require(not root.is_relative_to(self.volume) and not key.is_relative_to(self.volume),
                "Keep recovery material outside the image volume")
        folder = backup.create(root, key, PURPOSE, plan, self.source)
        print(f"Verified original backup {folder}", flush=True)
        for ident, changes in self.changes.items():
            doc = self.requests.find_one({"_id": ident})
            updated = self.convert(doc)
            selector = {"_id": ident, **{field: v[0] for field, v in changes.items()}}
            ops = {"$set": {k: updated[k] for k in changes if k in updated},
                   "$unset": {k: "" for k in changes if k not in updated}}
            result = self.requests.update_one(selector, {k: v for k, v in ops.items() if v})
            require(result.modified_count == 1, "Request write failed, stop and recover")
            require(self.requests.find_one({"_id": ident}) == updated, "Request recovery check failed")
        for name, (old, new) in self.detach.items():
            if old != new:
                result = self.images.update_one({"_id": name, "refs": old}, {"$set": {"refs": new}})
                require(result.modified_count == 1, "Shared metadata changed")
        for name in sorted(self.remove):
            row = self.images.find_one({"_id": name})
            if row is not None:
                require(all(TITLE.match(ref) for ref in references(row)), "Public references remain")
                require(self.images.delete_one({"_id": name, "refs": row.get("refs", {"$exists": False})}).deleted_count == 1,
                        "Metadata changed")
            path = self.originals / name
            if path.exists():
                original(path)
                path.unlink()
        for name in sorted(self.derivatives):
            path = self.cache / name
            check_file(path)
            path.unlink()
        for redis_key in sorted(self.keys):
            require(self.redis.delete(redis_key) == 1, "Redis state changed")
        self.verify(folder, key)
        return folder

    def verify(self, folder, key):
        receipt = backup.inspect(folder, key, PURPOSE)
        require(backup.fingerprint(self.source()) == receipt["after"], "Post-migration invariant check failed")
        for tag in TAGS:
            require(not self.requests.find_one({tag: {"$type": "string"}}, {"_id": 1}), "Legacy reference remains")
        print("Verified all retained records, originals, derivatives and cache entries")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("candidates", "preview", "apply", "verify", "extract"))
    parser.add_argument("--volume", type=Path)
    parser.add_argument("--approved", type=Path)
    parser.add_argument("--backup-root", type=Path)
    parser.add_argument("--backup", type=Path)
    parser.add_argument("--key-file", type=Path)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--confirm")
    parser.add_argument("--offline", action="store_true")
    args = parser.parse_args()
    os.umask(0o077)
    if args.mode == "extract":
        require(args.backup and args.key_file and args.out, "Specify backup, key file and new recovery directory")
        backup.inspect(args.backup, args.key_file, PURPOSE, args.out)
        return
    require(args.volume, "Specify the mounted Picfit volume")
    with MongoClient(os.environ["MONGODB_URI"]) as client, Redis.from_url(os.environ["PICFIT_REDIS_URI"]) as redis:
        task = Reconciliation(client.get_default_database(), redis, args.volume)
        if args.mode == "candidates":
            for candidate in task.candidates():
                print(candidate)
            return
        if args.mode == "verify":
            require(args.backup and args.key_file, "Specify backup and key file")
            task.verify(args.backup, args.key_file)
            return
        approved = set(args.approved.read_text("ascii").splitlines()) if args.approved else set()
        at = datetime.now(timezone.utc).replace(tzinfo=None, hour=0, minute=0, second=0, microsecond=0)
        plan = task.plan(at, approved)
        print(json.dumps(plan, sort_keys=True))
        if args.mode == "apply":
            require(args.offline and args.backup_root and args.key_file and args.confirm,
                    "Stop writers and specify --offline, --backup-root, --key-file and --confirm")
            task.apply(plan, args.confirm, args.backup_root, args.key_file)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # Database exceptions can include the complete failing document.
        reason = str(exc) if type(exc) is ValueError else type(exc).__name__
        sys.exit(f"Stopped ({reason}). Keep writers offline and follow the recovery instructions.")
