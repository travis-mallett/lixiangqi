"""Offline group role changes with disposable records and a separate recovery directory."""

import hashlib
from importlib import import_module
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import uuid

import bson
from pymongo import MongoClient

tool = import_module("tools.data_migration.20261226_group_membership")
backup = tool.backup
MONGO = os.getenv("LIXIANGQI_MIGRATION_TEST_URI")


@unittest.skipUnless(MONGO, "isolated MongoDB required")
class GroupMembershipTests(unittest.TestCase):
    def setUp(self):
        client = self.enterContext(MongoClient(MONGO))
        db = client["group_test_" + uuid.uuid4().hex]
        self.addCleanup(client.drop_database, db.name)
        self.task = tool.Conversion(db)
        self.groups = self.task.groups
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        self.enterContext(patch.object(backup, "DISPOSABLE", backup.DISPOSABLE.difference(
            p.lower() for p in self.root.parts)))
        self.key = self.root / "recovery.key"
        self.key.write_bytes(os.urandom(32))
        self.key.chmod(0o600)
        self.vault = self.root / "backups"
        self.vault.mkdir(mode=0o700)
        db.user4.insert_many([{"_id": "adult"}, {"_id": "guide", "kid": False},
                             {"_id": "kid", "kid": True}, {"_id": "pupil", "kid": True}])
        db.msg_msg.insert_one({"_id": "immutable", "audience": ["adult", "kid"], "text": "history"})
        self.groups.create_index("users")
        self.groups.insert_many([
            {"_id": "a", "users": ["kid", "guide", "adult"], "admins": ["kid"], "version": 7,
             "requests": ["pupil"], "previews": {"kid": {"text": "notes"}}, "hidden": ["kid"],
             "custom": {"binary": b"unique synthetic content", "sequence": bson.Int64(9)}},
            {"_id": "b", "users": ["adult", "kid", "guide"], "admins": ["guide", "kid"]},
            {"_id": "c", "users": ["kid", "pupil"], "admins": ["kid"]},
            {"_id": "d", "users": ["adult"], "admins": ["adult"], "requests": ["kid"]},
            {"_id": "e", "users": ["adult", "guide"], "admins": ["adult"]},
        ])
        self.original = list(self.groups.find().sort("_id", 1))

    def run_conversion(self):
        return self.task.apply(self.task.preview()["confirmation"], self.vault, self.key)

    def test_preview_backup_retention_recovery_and_repeat(self):
        plan = self.task.preview()
        self.assertEqual((plan["total"], plan["affected"]), (5, 4))
        self.assertEqual(list(self.groups.find().sort("_id", 1)), self.original)
        self.assertFalse(list(self.vault.iterdir()))
        folder = self.run_conversion()
        self.task.verify(folder, self.key)
        first, both, last, pending, same = self.groups.find().sort("_id", 1)
        self.assertEqual((first["admins"], first["users"], first["requests"], first["version"]),
                         (["guide"], ["guide", "adult"], [], 8))
        self.assertTrue(first["suspended"]["kid"]["soleAdmin"])
        self.assertEqual(first["suspended"]["pupil"]["request"], 0)
        self.assertEqual(both["admins"], ["guide"])
        self.assertEqual((last["users"], last["admins"]), ([], []))
        self.assertEqual(pending["requests"], [])
        self.assertEqual(same, self.original[-1])
        for key in ("previews", "hidden", "custom"):
            self.assertEqual(first[key], self.original[0][key])
        self.assertEqual(self.groups.database.msg_msg.find_one()["audience"], ["adult", "kid"])
        self.assertTrue(self.groups.database.user4.find_one({"_id": "kid"})["kid"])
        files = {f.name: f.read_bytes() for f in folder.iterdir()}
        self.assertEqual(files["SHA256SUMS"].decode(), hashlib.sha256(files["source.enc"]).hexdigest() +
                         "  source.enc\n")
        self.assertNotIn(b"unique synthetic content", files["source.enc"])
        recovery = self.root / "restore"
        backup.inspect(folder, self.key, tool.PURPOSE, recovery)
        self.assertEqual((recovery / "mongo/msg_group.bson").read_bytes(),
                         b"".join(bson.encode(doc) for doc in self.original))
        self.assertTrue((recovery / "mongo/msg_group.metadata.json").is_file())
        self.assertIsNone(self.run_conversion())
        self.assertEqual({f.name: f.read_bytes() for f in folder.iterdir()}, files)
        self.groups.update_one({"_id": "a"}, {"$set": {"description": "changed"}})
        with self.assertRaisesRegex(ValueError, "Unexpected"):
            self.task.verify(folder, self.key)

    def test_failed_backup_does_not_write(self):
        with patch.object(backup, "inspect", side_effect=ValueError("verification failed")):
            with self.assertRaisesRegex(ValueError, "verification failed"):
                self.run_conversion()
        self.assertEqual(list(self.groups.find().sort("_id", 1)), self.original)

    def test_stale_preview_or_new_account_transition_stops_the_run(self):
        plan = self.task.preview()
        self.groups.database.user4.update_one({"_id": "guide"}, {"$set": {"kid": True}})
        with self.assertRaisesRegex(ValueError, "Source or plan"):
            self.task.apply(plan["confirmation"], self.vault, self.key)
        create = backup.create

        def change(*args):
            folder = create(*args)
            self.groups.database.user4.update_one({"_id": "kid"}, {"$set": {"kid": False}})
            return folder

        with patch.object(backup, "create", change):
            with self.assertRaisesRegex(ValueError, "Source changed"):
                self.run_conversion()
        self.assertEqual(list(self.groups.find().sort("_id", 1)), self.original)

    def test_inconsistent_rosters_stop_before_backup(self):
        self.groups.update_one({"_id": "e"}, {"$set": {"admins": ["unknown"]}})
        with self.assertRaisesRegex(ValueError, "administrator"):
            self.run_conversion()
        self.assertFalse(list(self.vault.iterdir()))
