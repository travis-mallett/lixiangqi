"""Exercise the Swiss backfill on an isolated, disposable MongoDB database."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import unittest
import uuid
from datetime import datetime, timezone

from pymongo import MongoClient

MONGOSH = os.environ.get("LIXIANGQI_MONGOSH") or shutil.which("mongosh")
URI = os.environ.get("LIXIANGQI_MIGRATION_TEST_URI")
MIGRATION = Path(__file__).resolve().parents[1] / "20261229_swiss_final_ranks.js"


@unittest.skipUnless(URI and MONGOSH, "isolated MongoDB URI and mongosh required")
class SwissFinalRankTests(unittest.TestCase):
    def setUp(self):
        self.client = MongoClient(URI)
        self.db = self.client["swiss_rank_test_" + uuid.uuid4().hex]
        self.db.swiss.insert_one({
            "_id": "event", "nbPlayers": 4, "winnerId": "ivy", "finishedAt": datetime.now(timezone.utc),
        })
        self.original = [
            {"_id": "event:" + user, "s": "event", "u": user, "c": score}
            for user, score in [("elm", 2), ("bay", 1), ("yew", 2), ("ivy", 3)]
        ]
        self.db.swiss_player.insert_many(self.original)
        self.backup = self.db.swiss_player_before_final_ranks_20261229
        self.db.activity2.insert_one({"_id": "yew:1", "w": [{"i": "event", "r": 2}]})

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

    def test_respects_awarded_places_keeps_active_events_and_original_data(self):
        self.db.swiss.insert_one({"_id": "live"})
        self.db.swiss_player.insert_one({"_id": "live:elm", "s": "live", "u": "elm", "c": 0})
        self.migrate()
        self.migrate()
        players = list(self.db.swiss_player.find({"s": "event"}).sort("fr", 1))
        self.assertEqual([p["u"] for p in players], ["ivy", "yew", "elm", "bay"])
        self.assertNotIn("fr", self.db.swiss_player.find_one({"s": "live"}))
        self.assertEqual(list(self.backup.find().sort("_id", 1)), sorted(self.original, key=lambda p: p["_id"]))

    def test_conflicting_backup_blocks_the_event_without_overwriting_it(self):
        conflict = {**self.original[0], "a": True}
        self.backup.insert_one(conflict)
        self.migrate(success=False)
        self.assertEqual(self.db.swiss_player.count_documents({"fr": {"$exists": True}}), 0)
        self.assertEqual(self.backup.find_one({"_id": conflict["_id"]}), conflict)

    def test_interrupted_write_preserves_recovery_data_and_places(self):
        self.backup.insert_many([dict(row) for row in self.original])
        self.db.swiss_player.update_one({"u": "elm"}, {"$set": {"fr": 2}})
        self.db.activity2.delete_many({})
        self.migrate()
        self.assertEqual([p["u"] for p in self.db.swiss_player.find().sort("fr", 1)], ["ivy", "elm", "yew", "bay"])
        self.assertEqual(list(self.backup.find().sort("_id", 1)), sorted(self.original, key=lambda p: p["_id"]))

    def test_retains_the_unique_anonymized_winner(self):
        self.db.swiss.update_one({}, {"$set": {"winnerId": "ghost"}})
        self.db.swiss_player.update_one({"u": "ivy"}, {"$set": {"u": "!formerly"}})
        self.migrate()
        self.assertEqual(self.db.swiss_player.find_one({"fr": 1})["u"], "!formerly")

    def test_refuses_to_guess_between_anonymized_winners(self):
        self.db.swiss.update_one({}, {"$set": {"winnerId": "ghost"}})
        self.db.swiss_player.update_one({"u": "ivy"}, {"$set": {"u": "!one"}})
        self.db.swiss_player.update_one({"u": "elm"}, {"$set": {"u": "!two", "c": 3}})
        self.db.activity2.delete_many({})
        self.migrate(success=False)
        self.assertEqual(self.db.swiss_player.count_documents({"fr": {"$exists": True}}), 0)

    def test_conflicting_awards_fail_before_updates(self):
        self.db.activity2.insert_one({"_id": "elm:1", "w": [{"i": "event", "r": 2}]})
        self.migrate(success=False)
        self.assertEqual(self.db.swiss_player.count_documents({"fr": {"$exists": True}}), 0)

    def test_retains_a_winner_when_activity_is_missing(self):
        self.db.swiss_player.update_one({"u": "elm"}, {"$set": {"c": 3}})
        self.db.activity2.delete_one({"_id": "yew:1"})
        self.migrate()
        self.assertEqual(self.db.swiss_player.find_one({"fr": 1})["u"], "ivy")

    def test_requeues_only_interrupted_unambiguous_finals(self):
        def interrupted(name, **extra):
            doc = {
                "_id": name, "round": 3, "settings": {"n": 3, "i": 45},
                "nbPlayers": 2, "nbOngoing": 0, **extra,
            }
            self.db.swiss.insert_one(doc)
            self.db.swiss_player.insert_many([
                {"_id": f"{name}:{player}", "s": name, "u": player, "c": 2}
                for player in ("red", "black")
            ])
            self.db.swiss_pairing.insert_one({"_id": name, "s": name, "r": 3, "t": None})
            self.db.game5.insert_one({"_id": name, "iid": name, "s": 34})
            return doc

        ready = interrupted("ready")
        stale = interrupted("stale", nbOngoing=1)
        stale_missing = interrupted("stale_missing", nbOngoing=1)
        self.db.game5.delete_one({"_id": "stale_missing"})
        self.db.swiss_player.update_one({"s": "stale_missing"}, {"$set": {"fr": 1}})
        stale_live = interrupted("stale_live", nbOngoing=1)
        self.db.game5.update_one({"_id": "stale_live"}, {"$set": {"s": 20}})
        stale_manual = interrupted("stale_manual", nbOngoing=1, settings={"n": 3, "i": 99999999})
        stale_mismatch = interrupted("stale_mismatch", nbOngoing=1)
        self.db.game5.update_one({"_id": "stale_mismatch"}, {"$set": {"iid": "another"}})
        stale_ongoing = interrupted("stale_ongoing", nbOngoing=1)
        self.db.swiss_pairing.update_one({"s": "stale_ongoing"}, {"$set": {"t": True}})
        partial = interrupted("partial")
        self.db.swiss_player.update_one({"_id": "partial:red"}, {"$set": {"fr": 1}})
        paused = interrupted("paused", settings={"n": 3, "i": 99999999})
        earlier = interrupted("earlier", settings={"n": 4, "i": 45})
        scheduled = interrupted("scheduled", nextRoundAt=datetime.now(timezone.utc))
        scheduled = self.db.swiss.find_one({"_id": scheduled["_id"]})
        ongoing = interrupted("ongoing")
        self.db.swiss_pairing.update_one({"s": "ongoing"}, {"$set": {"t": True}})
        live = interrupted("live")
        self.db.game5.update_one({"_id": "live"}, {"$set": {"s": 20}})
        missing = interrupted("missing")
        self.db.game5.delete_one({"_id": "missing"})
        self.migrate()
        before = list(self.db.swiss.find().sort("_id"))
        self.migrate()
        self.assertEqual(list(self.db.swiss.find().sort("_id")), before)
        for row in [ready, partial, stale]:
            self.assertIsInstance(self.db.swiss.find_one({"_id": row["_id"]})["nextRoundAt"], datetime)
            self.assertEqual(self.db.swiss_before_finish_retry_20261229.find_one({"_id": row["_id"]}), row)
        for row in [
            paused, earlier, scheduled, ongoing, live, missing, stale_missing, stale_live,
            stale_manual, stale_mismatch, stale_ongoing,
        ]:
            self.assertEqual(self.db.swiss.find_one({"_id": row["_id"]}), row)
        self.assertEqual(self.db.swiss_before_finish_retry_20261229.count_documents({}), 3)

    def test_equal_valued_wrong_bson_type_blocks_recovery(self):
        conflict = {**self.original[0], "c": float(self.original[0]["c"])}
        self.backup.insert_one(conflict)
        self.migrate(success=False)
        self.assertEqual(self.db.swiss_player.count_documents({"fr": {"$exists": True}}), 0)
        self.assertIsInstance(self.backup.find_one({"_id": conflict["_id"]})["c"], float)
