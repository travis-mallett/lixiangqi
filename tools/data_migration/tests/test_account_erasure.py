"""Synthetic MongoDB and encrypted recovery tests for completed deletions."""
from datetime import datetime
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

tool = import_module("tools.data_migration.20261226_account_erasure")
backup = tool.backup
MONGO = os.getenv("LIXIANGQI_MIGRATION_TEST_URI")


@unittest.skipUnless(MONGO, "isolated MongoDB required")
class AccountErasureTests(unittest.TestCase):
    def setUp(self):
        client = self.enterContext(MongoClient(MONGO))
        db = client["erasure_test_" + uuid.uuid4().hex]
        self.addCleanup(client.drop_database, db.name)
        self.task = tool.Conversion(db)
        self.db = db
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        self.enterContext(patch.object(backup, "DISPOSABLE", backup.DISPOSABLE.difference(
            p.lower() for p in self.root.parts)))
        self.key = self.root / "recovery.key"
        self.key.write_bytes(os.urandom(32))
        self.key.chmod(0o600)
        self.vault = self.root / "backups"
        self.vault.mkdir(mode=0o700)

        self.at = at = datetime(2026, 1, 1)
        self.other = {"_id": "peer", "createdAt": at, "enabled": True, "email": "active@example.org"}
        db.user4.insert_many([
            {"_id": "former", "createdAt": at, "deletedAt": at, "prevEmail": "before@example.org"},
            {"_id": "elapsed", "createdAt": at, "deletedAt": at, "enabled": False,
             "email": "before@example.org", "verbatimEmail": "Before@example.org"},
            {"_id": "marked", "createdAt": at, "deletedAt": at, "enabled": False,
             "marks": ["troll"], "email": "retain@example.org"},
            {"_id": "closed", "createdAt": at, "enabled": False, "prevEmail": "reopen@example.org"},
            {"_id": "scheduled", "createdAt": at, "delete": {"requested": at}, "enabled": False},
            self.other,
        ])
        last = {"user": "former", "text": "copy", "date": at}
        peer = {"_id": "peer", "user": "peer", "text": "keep", "attachments": ["live"],
                "reply": last, "reactions": [{"user": "former"}, {"user": "peer"}],
                "card": {"poll": {"votes": [{"user": "former"}, {"user": "peer"}]}}}
        db.msg_msg.insert_many([
            {"_id": "dm", "user": "former", "text": "private", "history": [{"text": "old"}],
             "pinnedAt": at, "attachments": ["purge"], "card": {"preview": "copy"}, "requestDigest": "old"},
            {"_id": "group", "user": "marked", "audience": ["marked", "peer"], "text": "old"},
            {"_id": "welcome:former:1", "user": "lichess", "tid": "~" + "0" * 32,
             "text": "welcome", "welcomeUser": "Former"}, peer])
        db.msg_thread.insert_one({"_id": "former/peer", "users": ["former", "peer"], "lastMsg": last,
                                  "maskWith": last, "preview": {"former": last, "peer": last}})
        db.msg_group.insert_one({"_id": "room", "users": ["former", "peer"], "admins": ["former"],
                                 "requests": ["marked"], "blocked": ["former"], "suspended": {"marked": {}},
                                 "previews": {"former": last, "peer": last}})
        for u in ("former", "marked", "closed", "scheduled", "peer"):
            db.msg_organization.insert_one({"_id": u, "owner": u})
            db.security.insert_one({"_id": u, "user": u, "up": u == "peer"})
            db.note.insert_one({"_id": u, "to": u, "from": "guide", "mod": True})
            db.clas_student.insert_one({"_id": u, "userId": u})
            db.clas_invite.insert_one({"_id": u, "userId": u})
            db.title_request.insert_one({"_id": u, "userId": u, "idDocument": {"bytes": b"synthetic"}})
            db.notify.insert_one({"_id": u, "notifies": "peer", "content": {"type": "privateMessage", "user": u}})
        db.clas_clas.insert_one({"_id": "c", "teachers": ["former", "peer"], "created": {"by": "former"},
                                 "teacherInvites": [{"userId": "marked"}, {"userId": "scheduled"}]})
        db.clas_login.insert_one({"_id": "c", "codes": [{"user": "former"}, {"user": "peer"}]})
        db.ugc_attachment.insert_many([
            {"_id": "purge", "owner": "former", "bytes": b"original"},
            {"_id": "held", "owner": "marked", "hold": True, "bytes": b"held"},
            {"_id": "restricted", "owner": "former", "state": "restricted", "bytes": b"restricted"},
            {"_id": "live", "owner": "peer", "bytes": b"keep"}])
        db.ugc_attachment.create_index("owner")
        db.game5.insert_one({"_id": "game", "us": ["former", "peer"]})
        db.oauth2_access_token.insert_one({"_id": "grant", "userId": "peer"})

    def run_conversion(self):
        return self.task.apply(self.task.preview()["confirmation"], self.vault, self.key)

    def test_originals_preserved_and_live_scope_verified(self):
        db = self.db
        before = {c: list(db[c].find().sort("_id", 1)) for c in tool.COLLECTIONS}
        first = self.task.preview()
        self.assertEqual(first["deleted"], 3)
        self.assertEqual(first["full"], 2)
        self.assertEqual(first["before"], backup.fingerprint(self.task.source()))
        self.assertEqual(list(self.vault.iterdir()), [])
        folder = self.run_conversion()
        saved = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in folder.iterdir()}
        restored = self.root / "restored"
        backup.inspect(folder, self.key, tool.PURPOSE, restored)
        for name, docs in before.items():
            raw = (restored / "mongo" / (name + ".bson")).read_bytes()
            self.assertEqual(raw, b"".join(map(bson.encode, docs)))
            self.assertTrue((restored / "mongo" / (name + ".metadata.json")).is_file())
        for user in ("former", "elapsed"):
            self.assertTrue({"email", "prevEmail", "verbatimEmail"}.isdisjoint(db.user4.find_one({"_id": user})))
        self.assertEqual(db.user4.find_one({"_id": "peer"}), self.other)
        self.assertIn("email", db.user4.find_one({"_id": "marked"}))
        self.assertIn("prevEmail", db.user4.find_one({"_id": "closed"}))
        for c in ("note", "security"):
            self.assertEqual(set(db[c].distinct("_id")), {"marked", "peer", "closed", "scheduled"})
        for c in ("msg_organization", "notify", "title_request", "clas_invite", "clas_student"):
            self.assertEqual(set(db[c].distinct("_id")), {"peer", "closed", "scheduled"})
        for mid in ("dm", "group", "welcome:former:1"):
            msg = db.msg_msg.find_one({"_id": mid})
            self.assertEqual((msg["text"], msg["deletedAt"]), ("", self.at))
            self.assertTrue(set(tool.PAYLOAD).isdisjoint(msg))
        other = db.msg_msg.find_one({"_id": "peer"})
        self.assertEqual((other["text"], other["attachments"]), ("keep", ["live"]))
        self.assertNotIn("reply", other)
        self.assertEqual(other["reactions"], [{"user": "peer"}])
        self.assertEqual(other["card"]["poll"]["votes"], [{"user": "peer"}])
        self.assertEqual(db.msg_msg.find_one({"_id": "group"})["audience"], ["marked", "peer"])
        thread = db.msg_thread.find_one()
        self.assertEqual(thread["users"], ["former", "peer"])
        self.assertEqual(thread["del"], ["former"])
        self.assertEqual(thread["maskWith"]["text"], "")
        self.assertTrue(thread["preview"]["peer"]["deleted"] and thread["lastMsg"]["read"])
        room = db.msg_group.find_one()
        self.assertEqual((room["users"], room["admins"]), (["peer"], ["peer"]))
        self.assertEqual((room["suspended"], room["blocked"], room["requests"]), ({}, [], []))
        self.assertEqual(room["previews"]["peer"]["text"], "")
        self.assertEqual(db.clas_login.find_one()["codes"], [{"user": "peer"}])
        self.assertEqual(db.clas_clas.find_one()["teachers"], ["peer"])
        self.assertEqual(db.clas_clas.find_one()["teacherInvites"], [{"userId": "scheduled"}])
        self.assertEqual(list(db.ugc_attachment.find().sort("_id", 1)),
                         [d for d in before["ugc_attachment"] if d["_id"] != "purge"])
        self.assertEqual(db.game5.find_one()["us"], ["former", "peer"])
        self.assertEqual(db.oauth2_access_token.find_one()["userId"], "peer")
        self.assertIsNone(self.run_conversion())
        self.task.verify(folder, self.key)
        self.assertEqual(saved, {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in folder.iterdir()})

    def test_refuse_ambiguous_or_active_deletion(self):
        for value in ({"enabled": True}, {"marks": ["unknown"]}, {"delete": {"done": False}}):
            self.db.user4.update_one({"_id": "former"}, {"$set": value})
            with self.assertRaises(ValueError):
                self.task.preview()
            self.db.user4.update_one({"_id": "former"}, {"$unset": {k: "" for k in value}})
        self.db.title_request.update_one({"_id": "former"}, {"$set": {"selfie": "legacy"}})
        with self.assertRaises(ValueError):
            self.task.preview()
        self.assertFalse(list(self.vault.iterdir()))

    def test_no_writes_without_a_verified_original_and_stable_plan(self):
        before = self.task.preview()
        with patch.object(backup, "inspect", side_effect=ValueError("verification failed")):
            with self.assertRaises(ValueError):
                self.run_conversion()
        self.assertEqual(before, self.task.preview())
        self.db.ugc_attachment.update_one({"_id": "purge"}, {"$set": {"hold": True}})
        with self.assertRaises(ValueError):
            self.task.apply(before["confirmation"], self.vault, self.key)
        self.assertIn("prevEmail", self.db.user4.find_one({"_id": "former"}))
        self.assertTrue(self.db.ugc_attachment.find_one({"_id": "purge"})["hold"])

    def test_post_check_detects_unrelated_change_and_recovery_refuses_overwrite(self):
        folder = self.run_conversion()
        self.db.msg_msg.update_one({"_id": "peer"}, {"$set": {"text": "changed"}})
        with self.assertRaises(ValueError):
            self.task.verify(folder, self.key)
        with self.assertRaises(FileExistsError):
            backup.inspect(folder, self.key, tool.PURPOSE, self.vault)
