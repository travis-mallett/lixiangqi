"""Replay invariants independent of MongoDB and JVM availability."""

import datetime as dt
import hashlib
import unittest
from importlib import import_module
from unittest.mock import Mock

migration = import_module("tools.data_migration.20261219_puzzle_ratings")


class PuzzleRatingMigrationTest(unittest.TestCase):
    def test_curve(self):
        self.assertEqual([migration.seed(x) for x in (0, 3000)], [0, 2470])
        values = list(map(migration.seed, range(3001)))
        self.assertEqual(values, sorted(values))
        with self.assertRaises(ValueError):
            migration.seed(3001)

    def test_mismatch_aborts_before_writing(self):
        db = Mock()
        db.schema_migration.find_one.return_value = None
        db.puzzle2_publication.find_one.side_effect = [{"operation": None}, None]
        db.puzzle2_puzzle.find.return_value = [
            {"_id": "a", "fen": "f", "line": "l", "playback": {}}
        ]
        with self.assertRaisesRegex(ValueError, "Missing or changed"):
            migration.read_inputs(db, {"a": ["wrong", 1700]}, {})
        db.schema_migration.insert_one.assert_not_called()

    def test_completed_marker_prevents_second_replay(self):
        db = Mock()
        db.schema_migration.find_one.return_value = {"state": "complete"}
        migration.migrate(db, "apply", None)
        db.puzzle2_puzzle.find.assert_not_called()
        db.schema_migration.find_one.return_value = {"state": "applying"}
        with self.assertRaisesRegex(ValueError, "Interrupted"):
            migration.migrate(db, "apply", None)

    def test_old_and_new_rounds(self):
        date = dt.datetime(2026, 12, 13, tzinfo=dt.timezone.utc)
        rows = [
            {
                "pid": str(i),
                "_id": f"user:{i}",
                "d": date + dt.timedelta(seconds=i),
                "day": "0",
                "w": True,
            }
            for i in range(5)
        ]
        rows[2]["first"] = {"win": False, "ratingDiff": -50}
        rows[3]["first"] = {"rated": False, "win": True}
        ts = migration.stamp(date)
        key = hashlib.sha256(f"0:{ts}".encode()).hexdigest()[:24]
        archive = {"through": ts, "exceptions": {key: [0, 0, "mateIn1"]}}
        perf = {"nb": 2, "la": rows[4]["d"]}
        migration.classify(rows, perf, {"0": 1400}, archive)
        self.assertEqual([x["rated"] for x in rows], [False, False, True, False, True])
        self.assertEqual(rows[0]["angle"], "mateIn1")
        self.assertFalse(rows[2]["win"])
        with self.assertRaises(ValueError):
            migration.classify(rows, dict(perf, nb=1), {"0": 1400}, archive)
