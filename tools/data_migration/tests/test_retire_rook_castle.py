"""Check the preference migration in a dedicated disposable database."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import unittest
import uuid

from pymongo import MongoClient
from bson import BSON, Int64

MONGOSH = os.environ.get("LIXIANGQI_MONGOSH") or shutil.which("mongosh")
URI = os.environ.get("LIXIANGQI_MIGRATION_TEST_URI")
MIGRATION = Path(__file__).resolve().parents[1] / "20261229_retire_rook_castle.js"


@unittest.skipUnless(URI and MONGOSH, "isolated MongoDB URI and mongosh required")
class RetireRookCastleTests(unittest.TestCase):
    def setUp(self):
        self.client = MongoClient(URI)
        self.db = self.client["pref_qa_" + uuid.uuid4().hex]
        self.backup = self.db.pref_before_retire_rook_castle_20261229
        self.originals = [
            {"_id": "amber", "rookCastle": 0, "ratings": 1, "appearance": {"theme": "dark"}},
            {"_id": "cobalt", "rookCastle": 1, "keyboardMove": 1},
            {"_id": "green", "ratings": 0},
        ]
        self.db.pref.insert_many(self.originals)

    def tearDown(self):
        self.client.drop_database(self.db.name)
        self.client.close()

    def migrate(self, success=True):
        result = subprocess.run(
            [MONGOSH, URI, "--quiet", "--eval",
             f"db = db.getSiblingDB({json.dumps(self.db.name)}); load({json.dumps(MIGRATION.as_posix())});"],
            capture_output=True, text=True, timeout=60,
        )
        self.assertEqual(result.returncode == 0, success, result.stdout + result.stderr)

    def test_resumes_and_preserves_backups_and_unrelated_values(self):
        self.backup.insert_one(self.originals[0])
        self.migrate()
        self.migrate()
        self.assertEqual(list(self.backup.find().sort("_id")), self.originals[:2])
        expected = [{k: v for k, v in doc.items() if k != "rookCastle"} for doc in self.originals]
        self.assertEqual(list(self.db.pref.find().sort("_id")), expected)

    def test_conflicting_backup_blocks_all_updates(self):
        self.backup.insert_one({"_id": "cobalt", "rookCastle": 1})
        self.migrate(success=False)
        self.assertEqual(list(self.db.pref.find().sort("_id")), self.originals)

    def test_equal_number_with_wrong_bson_type_blocks_all_updates(self):
        saved = {**self.originals[0], "rookCastle": Int64(0)}
        self.backup.insert_one(saved.copy())
        self.migrate(success=False)
        self.assertEqual(list(self.db.pref.find().sort("_id")), self.originals)
        self.assertEqual(BSON.encode(self.backup.find_one({"_id": "amber"})), BSON.encode(saved))

    def test_preserves_bson_types_in_recovery_copy(self):
        doc = {"_id": "numeric", "rookCastle": 0, "nested": {"long": Int64(1), "double": 1.0}}
        self.db.pref.insert_one(doc.copy())
        self.migrate()
        self.assertEqual(BSON.encode(self.backup.find_one({"_id": "numeric"})), BSON.encode(doc))

    def test_invalid_value_blocks_all_updates(self):
        self.db.pref.insert_one({"_id": "unexpected", "rookCastle": "yes"})
        self.migrate(success=False)
        self.assertEqual(self.db.pref.count_documents({"rookCastle": {"$exists": True}}), 3)
