"""Destructive cases use a unique Mongo database, Redis prefix and synthetic volume."""

import hashlib
import os
import tempfile
import unittest
import uuid
from datetime import datetime, timedelta
from importlib import import_module
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

import bson
from PIL import Image
from pymongo import MongoClient
from redis import Redis

tool = import_module("tools.data_migration.20261226_title_documents")
backup = tool.backup
MONGO = os.getenv("LIXIANGQI_MIGRATION_TEST_URI")
REDIS = os.getenv("LIXIANGQI_MIGRATION_REDIS_TEST_URI")
NOW = datetime(2026, 12, 20)


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.keys = self.root / "recover.key"
        self.keys.write_bytes(os.urandom(32))
        self.keys.chmod(0o600)
        self.backups = self.root / "vault"
        self.backups.mkdir(mode=0o700)
        # Only the temporary test volume may be disposable.
        self.enterContext(patch.object(backup, "DISPOSABLE", backup.DISPOSABLE.difference(
            p.lower() for p in self.root.parts)))

    def test_verified_round_trip_and_corruption_of_a_copy(self):
        def source():
            yield "mongo/example.bson", b"saved"
            yield "mongo/example.bson", b" record"

        plan = {"before": backup.fingerprint(source())}
        first = backup.create(self.backups, self.keys, "sample", plan, source)
        second = backup.create(self.backups, self.keys, "sample", plan, source)
        self.assertNotEqual(first, second)
        self.assertNotIn(b"saved", (first / "source.enc").read_bytes())
        restored = self.backups / "new"
        backup.inspect(first, self.keys, "sample", restored)
        self.assertEqual((restored / "mongo/example.bson").read_bytes(), b"saved record")
        with self.assertRaises(FileExistsError):
            backup.inspect(first, self.keys, "sample", restored)
        copy = self.backups / "damaged"
        copy.mkdir(mode=0o700)
        (copy / "SHA256SUMS").write_bytes((first / "SHA256SUMS").read_bytes())
        (copy / "source.enc").write_bytes((first / "source.enc").read_bytes()[:-1])
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            backup.inspect(copy, self.keys, "sample")
        backup.inspect(first, self.keys, "sample")

    def test_refuse_disposable_git_and_key_destinations(self):
        for name in ("build", "target", "clone"):
            path = self.backups / name
            path.mkdir(mode=0o700)
            if name == "clone":
                (path / ".git").mkdir()
            with self.assertRaises(ValueError):
                backup.private_path(path)
        with self.assertRaises(ValueError):
            backup.key_bytes(self.keys, self.root)


@unittest.skipUnless(MONGO and REDIS, "requires disposable migration services")
class ReconciliationTests(unittest.TestCase):
    def setUp(self):
        SnapshotTests.setUp(self)
        prefix = "fixture" + uuid.uuid4().hex
        self.enterContext(patch.object(tool, "PREFIX", prefix + ":"))
        client = self.enterContext(MongoClient(MONGO, serverSelectionTimeoutMS=6000))
        self.db = client[prefix]
        self.addCleanup(client.drop_database, prefix)
        self.redis = self.enterContext(Redis.from_url(REDIS))
        self.addCleanup(self.clear_test_keys, prefix)
        self.images = self.root / "volume"
        self.originals = self.images / "originals"
        self.cache = self.images / "cache"
        self.originals.mkdir(parents=True)
        self.cache.mkdir()

        self.live = self.add_image(1, ["title-request.idDocument:req"])
        self.expired = self.add_image(2, ["title-request.selfie:expired"])
        self.shared = self.add_image(3, ["title-request.selfie:req", "team:club"])
        self.ordinary = self.add_image(4, ["ublog:post"])
        self.cancelled = self.add_image(5, ["title-request.selfie:cancelled"])
        self.unknown = self.add_image(6)
        self.approved = self.add_image(7)
        self.approval = {self.line(self.approved)}
        for name in (self.live, self.ordinary, self.shared, self.approved):
            self.add_cache(name)

        self.db.title_request.insert_many([
            {"_id": "req", "userId": "alice", "data": {"realName": "Test Player"},
             "history": [{"at": NOW - timedelta(days=3)}], "idDocument": self.live, "selfie": self.shared},
            {"_id": "expired", "userId": "bob", "history": [{"at": NOW - timedelta(days=32)}],
             "selfie": self.expired, "awardedTitle": "GM"},
        ])
        self.db.picfit_image.create_index("user")
        self.db.user4.insert_one({"_id": "alice", "email": "alice@example.org"})
        self.redis.set(prefix + "-unrelated", "keep")
        self.addCleanup(self.redis.delete, prefix + "-unrelated")
        self.other_key = prefix + "-unrelated"

    def clear_test_keys(self, prefix):
        for key in self.redis.scan_iter(match=prefix + ":*"):
            self.redis.delete(key)

    def scan(self):
        return tool.Reconciliation(self.db, self.redis, self.images)

    def line(self, name):
        return hashlib.sha256((self.originals / name).read_bytes()).hexdigest() + "  " + name

    def add_image(self, index, refs=None):
        output = BytesIO()
        exif = Image.Exif()
        exif[270] = "fixture-private"
        exif[274] = 6
        Image.new("RGB", (11, 7), (10, 20, index*20)).save(output, "JPEG", exif=exif)
        data = output.getvalue()
        name = tool.base64.urlsafe_b64encode(hashlib.sha256(data).digest()).decode()[:12] + ".jpg"
        (self.originals / name).write_bytes(data)
        if refs:
            self.db.picfit_image.insert_one({"_id": name, "user": "alice", "refs": refs, "unrelated": 42})
        return name

    def add_cache(self, name):
        child = hashlib.sha256(name.encode()).hexdigest()[:32]
        self.redis.sadd(tool.parent(name), child)
        self.redis.set(tool.PREFIX + child, child + ".webp")
        (self.cache / (child + ".webp")).write_bytes(name.encode())

    def test_preview_conversion_exact_recovery_and_second_run(self):
        task = self.scan()
        before = backup.fingerprint(task.source())
        original_requests = list(self.db.title_request.find({}).sort("_id"))
        raw = (self.originals / self.live).read_bytes()
        plan = task.plan(NOW, self.approval)
        self.assertEqual(before, plan["before"])
        self.assertEqual(backup.fingerprint(task.source()), before)
        self.assertEqual(plan["counts"]["unclassified_preserved"], 1)
        folder = task.apply(plan, plan["confirmation"], self.backups, self.keys)
        self.scan().verify(folder, self.keys)
        active = self.db.title_request.find_one({"_id": "req"})
        self.assertEqual(active["data"], {"realName": "Test Player"})
        for tag in tool.TAGS:
            photo = active[tag]["bytes"]
            self.assertNotIn(b"fixture-private", photo)
            self.assertEqual(Image.open(BytesIO(photo)).size, (7, 11))
        old = self.db.title_request.find_one({"_id": "expired"})
        self.assertNotIn("selfie", old)
        self.assertEqual(old["awardedTitle"], "GM")
        self.assertEqual(self.db.picfit_image.find_one({"_id": self.shared})["refs"], ["team:club"])
        self.assertEqual(self.redis.get(self.other_key), b"keep")
        self.assertEqual(self.db.user4.find_one({})["email"], "alice@example.org")
        self.assertEqual({p.name for p in self.originals.iterdir()}, {self.unknown, self.shared, self.ordinary})
        self.assertEqual({p.read_text() for p in self.cache.iterdir()}, {self.shared, self.ordinary})
        self.assertFalse(self.redis.exists(tool.parent(self.live)))
        self.assertFalse(self.redis.exists(tool.parent(self.approved)))
        self.assertTrue(self.redis.exists(tool.parent(self.shared)))
        recovery = self.backups / "restore"
        backup.inspect(folder, self.keys, tool.PURPOSE, recovery)
        self.assertEqual(bson.decode_all((recovery / "mongo/title_request.bson").read_bytes()), original_requests)
        self.assertEqual((recovery / "images/originals" / self.live).read_bytes(), raw)
        self.assertTrue((recovery / "images/originals" / self.approved).exists())
        saved = bson.decode_all((recovery / "picfit-redis.bson").read_bytes())
        self.assertEqual(len(saved), 8)
        item = next(r for r in saved if r["key"] == tool.parent(self.live).encode())
        self.redis.restore(tool.PREFIX + "testrestore", 0, item["dump"])
        self.assertEqual(self.redis.scard(tool.PREFIX + "testrestore"), 1)
        self.redis.delete(tool.PREFIX + "testrestore")
        second = self.scan()
        repeat = second.plan(NOW, set())
        self.assertEqual(repeat["before"], repeat["after"])
        self.assertEqual(repeat["before"], plan["after"])
        second.apply(repeat, repeat["confirmation"], self.backups, self.keys)
        backup.inspect(folder, self.keys, tool.PURPOSE)
        (self.originals / self.shared).write_bytes(b"changed")
        with self.assertRaisesRegex(ValueError, "invariant"):
            second.verify(folder, self.keys)

    def test_refuse_missing_source_wrong_confirmation_untrusted_orphan_and_failed_backup(self):
        before = backup.fingerprint(self.scan().source())
        with self.assertRaises(ValueError):
            self.scan().plan(NOW, {self.line(self.ordinary)})
        task = self.scan()
        plan = task.plan(NOW, self.approval)
        with self.assertRaises(ValueError):
            task.apply(plan, "wrong", self.backups, self.keys)
        with patch.object(backup, "inspect", side_effect=ValueError("cannot verify")):
            with self.assertRaisesRegex(ValueError, "cannot verify"):
                task.apply(plan, plan["confirmation"], self.backups, self.keys)
        self.assertEqual(before, backup.fingerprint(task.source()))
        (self.originals / self.live).unlink()
        with self.assertRaises(FileNotFoundError):
            self.scan().plan(NOW, set())

    def test_changed_source_or_invalid_cache_paths_fail_closed(self):
        task = self.scan()
        plan = task.plan(NOW, self.approval)
        self.db.picfit_image.update_one({"_id": self.shared}, {"$push": {"refs": "team:second"}})
        with self.assertRaisesRegex(ValueError, "fingerprint"):
            task.apply(plan, plan["confirmation"], self.backups, self.keys)
        self.assertTrue((self.originals / self.live).exists())
        self.assertEqual(self.db.title_request.find_one({"_id": "req"})["selfie"], self.shared)
        child = next(iter(self.redis.smembers(tool.parent(self.live)))).decode()
        self.redis.set(tool.PREFIX + child, "../other")
        with self.assertRaisesRegex(ValueError, "derivative path"):
            self.scan().plan(NOW, self.approval)

    def test_interruption_does_not_change_backup(self):
        task = self.scan()
        plan = task.plan(NOW, self.approval)
        with patch.object(self.redis, "delete", side_effect=RuntimeError("interrupted")):
            with self.assertRaisesRegex(RuntimeError, "interrupted"):
                task.apply(plan, plan["confirmation"], self.backups, self.keys)
        folder, = self.backups.iterdir()
        receipt = backup.inspect(folder, self.keys, tool.PURPOSE)
        self.assertEqual(receipt["before"], plan["before"])
        with self.assertRaisesRegex(ValueError, "invariant"):
            task.verify(folder, self.keys)
