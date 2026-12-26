"""Exercise token conversion against a fresh, synthetic database for each test."""

from datetime import datetime
import hashlib
from importlib import import_module
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import uuid

import bson
from pymongo import MongoClient

tool = import_module("tools.data_migration.20261226_oauth_token_storage")
backup = tool.backup
MONGO = os.getenv("LIXIANGQI_MIGRATION_TEST_URI")


@unittest.skipUnless(MONGO, "isolated MongoDB required")
class TokenStorageTests(unittest.TestCase):
    def setUp(self):
        client = self.enterContext(MongoClient(MONGO))
        db = client["token_conversion_test_" + uuid.uuid4().hex]
        self.addCleanup(client.drop_database, db.name)
        self.task = tool.Conversion(db)
        self.tokens = self.task.tokens
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        self.enterContext(patch.object(backup, "DISPOSABLE", backup.DISPOSABLE.difference(
            p.lower() for p in self.root.parts)))
        self.key = self.root / "recovery.key"
        self.key.write_bytes(os.urandom(32))
        self.key.chmod(0o600)
        self.vault = self.root / "backups"
        self.vault.mkdir(mode=0o700)
        self.tokens.create_index("expires", expireAfterSeconds=0)
        self.tokens.create_index("userId")
        origins = [None, "org.lixiangqi.mobile://", "com.lixiangqi.mobile://",
                   "org.lixiangqi.kids://", "https://example.test", None, None]
        for i, origin in enumerate(origins):
            plain = "local-synthetic-token-" + str(i)
            record = {
                "_id": hashlib.sha256(plain.encode()).hexdigest(),
                "userId": "local" + str(i), "scopes": ["team:read", "bot:play"],
                "created": datetime(2023, 3, 1), "used": datetime(2025, 6, 5),
                "other": {"opaque": b"binary", "plain": "nested data", "number": bson.Int64(1)},
            }
            if origin:
                record.update(clientOrigin=origin, expires=datetime(2100, 1, 1))
            if i == 5:
                record.update(expires=None)
            if i != 6:
                record.update(plain=plain)
            self.tokens.insert_one(record)
        self.original = list(self.tokens.find().sort("_id", 1))
        db.security.insert_one({"_id": "session", "plain": "other collection"})

    def run_conversion(self):
        return self.task.apply(self.task.preview()["confirmation"], self.vault, self.key)

    def test_preserves_lookup_expiration_unknown_fields_indexes_and_exact_backup(self):
        plan = self.task.preview()
        self.assertEqual((plan["total"], plan["affected"]), (7, 6))
        self.assertEqual(list(self.tokens.find().sort("_id", 1)), self.original)
        self.assertFalse(list(self.vault.iterdir()))
        folder = self.run_conversion()
        self.task.verify(folder, self.key)
        for doc in self.original:
            self.assertEqual(self.tokens.find_one({"_id": doc["_id"]}),
                             {k: v for k, v in doc.items() if k != "plain"})
        self.assertEqual(self.tokens.database.security.find_one()["plain"], "other collection")
        saved = {f.name: f.read_bytes() for f in folder.iterdir()}
        self.assertNotIn(b"local-synthetic-token-", saved["source.enc"])
        self.assertEqual(saved["SHA256SUMS"].decode(), hashlib.sha256(saved["source.enc"]).hexdigest() +
                         "  source.enc\n")
        recovery = self.root / "restore"
        backup.inspect(folder, self.key, tool.PURPOSE, recovery)
        raw = (recovery / "mongo" / (tool.COLLECTION + ".bson")).read_bytes()
        self.assertEqual(raw, b"".join(bson.encode(doc) for doc in self.original))
        metadata = json.loads((recovery / "mongo" / (tool.COLLECTION + ".metadata.json")).read_text())
        self.assertEqual({i["name"] for i in metadata["indexes"]}, {"_id_", "userId_1", "expires_1"})
        self.assertIsNone(self.run_conversion())
        self.assertEqual({f.name: f.read_bytes() for f in folder.iterdir()}, saved)
        self.tokens.update_one({}, {"$set": {"scopes": []}})
        with self.assertRaisesRegex(ValueError, "Unexpected record"):
            self.task.verify(folder, self.key)

    def test_backup_verification_failure_leaves_all_originals(self):
        with patch.object(backup, "inspect", side_effect=ValueError("verification failed")):
            with self.assertRaisesRegex(ValueError, "verification failed"):
                self.run_conversion()
        self.assertEqual(list(self.tokens.find().sort("_id", 1)), self.original)
        failed, = self.vault.iterdir()
        first = (failed / "source.enc").read_bytes()
        self.assertNotEqual(failed, self.run_conversion())
        self.assertEqual((failed / "source.enc").read_bytes(), first)

    def test_rejects_stale_preview_and_writes_during_capture(self):
        plan = self.task.preview()
        self.tokens.update_one({}, {"$set": {"description": "changed"}})
        with self.assertRaisesRegex(ValueError, "Source or plan"):
            self.task.apply(plan["confirmation"], self.vault, self.key)
        create = backup.create

        def change(*args):
            folder = create(*args)
            self.tokens.update_one({}, {"$set": {"description": "changed again"}})
            return folder

        with patch.object(backup, "create", change):
            with self.assertRaisesRegex(ValueError, "Source changed"):
                self.run_conversion()
        self.assertEqual(self.tokens.count_documents(tool.HAS_PLAIN), 6)

    def test_refuses_unknown_collection_or_inconsistent_lookup(self):
        self.tokens.update_one(tool.HAS_PLAIN, {"$set": {"plain": "inconsistent"}})
        with self.assertRaisesRegex(ValueError, "Inconsistent"):
            self.run_conversion()
        self.assertEqual(self.tokens.count_documents(tool.HAS_PLAIN), 6)
        self.assertFalse(list(self.vault.iterdir()))
        self.tokens.rename("fixture_other")
        with self.assertRaisesRegex(ValueError, "Check the token collection"):
            self.task.preview()
