#!/usr/bin/env python3
"""Remove redundant bearer fields during an offline maintenance window. See the companion runbook."""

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


COLLECTION = "oauth2_access_token"
PURPOSE = "oauth-tokens"
HAS_PLAIN = {"plain": {"$exists": True}}
require = backup.require


def expected(raw):
    doc = bson.decode(raw)
    if "plain" not in doc:
        return raw
    require(bson.encode(doc) == raw, "Unexpected BSON encoding, inspect privately")
    plain = doc.pop("plain")
    require(isinstance(plain, str) and hashlib.sha256(plain.encode()).hexdigest() == doc["_id"],
            "Inconsistent token record, inspect privately")
    return bson.encode(doc)


class Conversion:
    def __init__(self, database):
        self.tokens = database.get_collection(
            COLLECTION, read_preference=ReadPreference.PRIMARY, read_concern=ReadConcern("majority"),
            write_concern=WriteConcern(w="majority", j=True)
        )

    def identity(self):
        row = next(self.tokens.database.list_collections(filter={"name": COLLECTION}), None)
        require(row and row["type"] == "collection" and "uuid" in row["info"], "Check the token collection")
        return str(row["info"]["uuid"].hex())

    def source(self):
        return backup.collection_entries(self.tokens)

    def preview(self):
        plan = {
            "collection": self.identity(),
            "total": self.tokens.count_documents({}),
            "affected": self.tokens.count_documents(HAS_PLAIN),
            "before": backup.fingerprint(self.source()),
            "after": backup.fingerprint(backup.collection_entries(self.tokens, expected)),
        }
        plan["confirmation"] = hashlib.sha256(json.dumps(plan, sort_keys=True).encode()).hexdigest()
        return plan

    def apply(self, confirmation, root, key):
        plan = self.preview()
        require(confirmation == plan["confirmation"], "Source or plan changed, repeat preview")
        if not plan["affected"]:
            require(plan["before"] == plan["after"], "Unstable source")
            print("Already converted. No changes.")
            return None
        folder = backup.create(root, key, PURPOSE, plan, self.source)
        print("Verified original backup:", folder, flush=True)
        require(self.preview() == plan, "Source changed after backup, stop all writers")
        result = self.tokens.update_many(HAS_PLAIN, {"$unset": {"plain": ""}}, upsert=False)
        require(result.matched_count == result.modified_count == plan["affected"], "Unexpected update count")
        self.verify(folder, key)
        return folder

    def verify(self, folder, key):
        plan = backup.inspect(folder, key, PURPOSE)
        require(plan["collection"] == self.identity(), "Wrong collection")
        require(self.tokens.count_documents(HAS_PLAIN) == 0, "An unconverted record remains")
        require(self.tokens.count_documents({}) == plan["total"], "Token count changed")
        require(backup.fingerprint(self.source()) == plan["after"], "Unexpected record or index change")
        print("Verified", plan["total"], "tokens with zero plain fields and all other fields unchanged")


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
