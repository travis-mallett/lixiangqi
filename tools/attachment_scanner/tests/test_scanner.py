import base64
import hashlib
import io
import os
import unittest
import uuid
from datetime import timedelta
from unittest.mock import patch

from PIL import Image, PngImagePlugin
from pymongo import MongoClient
from pymongo.errors import DuplicateKeyError

import screen
import worker


def png():
    out = io.BytesIO()
    info = PngImagePlugin.PngInfo()
    info.add_text("private", "private camera metadata")
    Image.new("RGB", (12, 8), "#257883").save(out, format="PNG", pnginfo=info)
    return out.getvalue()


def draft(data, name):
    return {"bytes": data, "sourceDigest": hashlib.sha256(data).hexdigest(), "name": name}


def general(flag=False):
    flags = {k: False for k in ("sexual", "violence", "violence/graphic", "self-harm")}
    flags["violence"] = flag
    return {"model": "omni-moderation-2024-09-26", "results": [
        {"flagged": flag, "categories": flags, "category_scores": {k: float(v) for k, v in flags.items()}}]}


class ScannerTest(unittest.TestCase):
    env = {"UGC_CLAMD_SOCKET": "/test", "UGC_OPENAI_KEY": "fixture"}

    def test_only_normalized_image_reaches_openai(self):
        with patch.object(screen, "malware") as av, patch.object(screen, "post_json", return_value=general()) as send:
            result = screen.screen(draft(png(), "board.png"), self.env)
        av.assert_called_once()
        send.assert_called_once()
        url, token, body = send.call_args.args
        self.assertEqual(url, "https://api.openai.com/v1/moderations")
        self.assertEqual(set(body), {"model", "input"})
        self.assertEqual(body["model"], "omni-moderation-latest")
        self.assertEqual(base64.b64decode(body["input"][0]["image_url"]["url"].split(",")[1]), result.data)
        self.assertNotIn(b"private camera", result.data)
        self.assertEqual(result.detectors["pipeline"], "photo-openai-1")

    def test_profile_accepts_only_static_photos_and_screens_the_published_thumbnail(self):
        image = io.BytesIO()
        Image.new("RGB", (1600, 800)).save(image, "JPEG")
        with patch.object(screen, "malware"), patch.object(screen, "post_json", return_value=general()) as detector:
            row = {**draft(image.getvalue(), "picture"), "audience": "profile/alice"}
            checked = screen.screen(row, self.env)
            with Image.open(io.BytesIO(checked.data)) as normalized:
                self.assertEqual((normalized.format, normalized.size), ("WEBP", (512, 256)))
            self.assertEqual(detector.call_args.args[2]["model"], screen.MODEL)
            pixels = detector.call_args.args[2]["input"][0]["image_url"]["url"]
            self.assertEqual(base64.b64decode(pixels.split(",")[1]), checked.data)
            frames = [Image.new("RGB", (8, 8), c) for c in ("red", "blue")]
            animation = io.BytesIO()
            frames[0].save(animation, format="PNG", save_all=True, append_images=frames[1:])
            for data in (animation.getvalue(), b"notes", bytes(screen.PICTURE_LIMIT + 1)):
                with self.assertRaises(screen.Rejected):
                    screen.screen({**draft(data, "picture.txt"), "audience": "profile/alice"}, self.env)
            self.assertEqual(detector.call_count, 1)

    def test_held_images_never_reach_openai(self):
        with patch.object(screen, "post_json") as send, self.assertRaises(screen.Restricted):
            screen.screen({**draft(png(), "photo.png"), "hold": True}, self.env)
        send.assert_not_called()

    def test_invalid_general_response_and_changed_bytes(self):
        for response in [{}, {"model":"x","results":[]}, {"model":screen.MODEL, "results":[{"flagged": False}]}]:
            with self.assertRaises(screen.Unavailable):
                screen.general_verdict(response)
        with self.assertRaises(screen.Unavailable):
            screen.screen({**draft(png(), "img.png"), "bytes": b"different"}, {})
        self.assertEqual(screen.general_verdict(general(True))[1], ["violence"])

    def test_private_documents_and_renamed_photo(self):
        with patch.object(screen, "malware") as av, patch.object(screen, "post_json", return_value=general()) as provider:
            for name in ("contract.pdf", "backup.zip", "README"):
                original = b"document bytes"
                item = screen.screen({**draft(original, name), "audience": "msg/bob"}, self.env)
                self.assertEqual((item.mime, item.data), ("application/octet-stream", original))
            provider.assert_not_called()
            item = screen.screen({**draft(png(), "download.bin"), "audience": "msg/bob"}, self.env)
            self.assertEqual(item.mime, "image/webp")
            provider.assert_called_once()
            self.assertEqual(av.call_count, 4)

    def test_inbox_camera_photo_preserves_orientation_and_stores_only_screened_webp(self):
        source = io.BytesIO()
        exif = Image.Exif()
        exif[274] = 6
        exif[271] = "private camera metadata"
        Image.new("RGB", (8000, 6000), "#967a52").save(source, "JPEG", exif=exif)
        data = source.getvalue()
        with patch.object(screen, "malware"), patch.object(screen, "post_json", return_value=general()) as provider:
            item = screen.screen({**draft(data, "camera.jpg"), "audience": "msg/bob"}, self.env)
        with Image.open(io.BytesIO(item.data)) as photo:
            self.assertEqual((photo.format, photo.size), ("WEBP", (1536, 2048)))
            self.assertFalse(photo.getexif())
        self.assertLess(len(item.data), screen.LIMIT)
        screened = provider.call_args.args[2]["input"][0]["image_url"]["url"].split(",")[1]
        self.assertEqual(base64.b64decode(screened), item.data)

    def test_larger_inbox_allowance_only_publishes_normalized_photos(self):
        photo = png().ljust(screen.INBOX_PHOTO_LIMIT, b"\0")
        self.assertEqual(screen.normalize(photo, ".bin", private=True)[1], "image/webp")
        for data, ext in [(photo + b"x", ".png"), (bytes(screen.LIMIT + 1), ".jpg"),
                          (b"oversized for local configuration", ".txt"), (b"0000ftyp" + b"x" * 64, ".mov")]:
            with self.subTest(ext=ext), self.assertRaisesRegex(screen.Rejected, "fileTooLarge"):
                screen.normalize(data, ext, private=True, photo_only=True)
        with self.assertRaisesRegex(screen.Rejected, "fileTooLarge"):
            screen.normalize(photo, ".png")

    def test_private_clip_is_reencoded_and_its_visible_frames_screened(self):
        import subprocess
        data = subprocess.check_output(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=blue:s=96x72",
                                        "-t", "1", "-c:v", "libx264", "-threads", "1", "-movflags",
                                        "frag_keyframe+empty_moov", "-f", "mp4", "pipe:1"])
        with patch.object(screen, "malware"), patch.object(screen, "post_json", return_value=general()) as provider:
            item = screen.screen({**draft(data, "movie.mov"), "audience": "msg/bob"}, self.env)
            self.assertEqual(item.mime, "video/mp4")
            self.assertNotEqual(item.data, data)
            self.assertTrue(provider.call_args.args[2]["input"])
            self.assertEqual(item.detectors["pipeline"], "video-openai-1")

    def test_private_animation_screens_every_frame(self):
        frames = [Image.new("RGB", (12, 8), color) for color in ("red", "green", "blue")]
        stream = io.BytesIO()
        frames[0].save(stream, format="GIF", save_all=True, append_images=frames[1:], duration=80)
        with patch.object(screen, "malware"), patch.object(screen, "post_json", return_value=general()) as provider:
            item = screen.screen({**draft(stream.getvalue(), "album.gif"), "audience": "msg/bob"}, self.env)
            self.assertEqual(len(provider.call_args.args[2]["input"]), 3)
            with Image.open(io.BytesIO(item.data)) as decoded:
                self.assertEqual((decoded.format, decoded.n_frames), ("WEBP", 3))

    def test_type_size_and_text(self):
        for name, data in [(".jpg", png()), (".png", b"plain"), (".txt", b"\x00bad"),
                           (".pgn", b"no tags"), (".pdf", b"%PDF-1"), (".txt", b"x" * (screen.LIMIT + 1))]:
            with self.subTest(name=name), self.assertRaises(screen.Rejected):
                screen.normalize(data, name)
        with patch.object(screen, "malware") as av, patch.object(screen, "post_json") as provider:
            for name, text in [("notes.txt", "Good game"), ("notes.txt", "好棋"), ("notes.txt", "Ván cờ hay"),
                               ("game.pgn", '[Event "Game analysis"]\n\n{Nice cannon sacrifice.}')]:
                data = text.encode()
                checked = screen.screen(draft(data, name), self.env)
                self.assertEqual(checked.data, data)
                self.assertEqual(set(checked.detectors), {"clamav"})
            self.assertEqual(av.call_count, 4)
            provider.assert_not_called()


@unittest.skipUnless(os.getenv("LIXIANGQI_MSG_TEST_URI"), "requires isolated Mongo")
class LifecycleTest(unittest.TestCase):
    def setUp(self):
        self.client = MongoClient(os.environ["LIXIANGQI_MSG_TEST_URI"], serverSelectionTimeoutMS=3000, tz_aware=True)
        self.db = self.client["ugc_test_" + uuid.uuid4().hex]
        self.coll = self.db.ugc_attachment
        self.addCleanup(self.client.close)
        self.addCleanup(self.client.drop_database, self.db.name)

    def test_cleanup_respects_original_group_audience_and_direct_participants(self):
        at = worker.now()
        cases = [
            ("partly-hidden-group", ["a", "b", "c", "d"], ["a", "b", "former-member"], True),
            ("fully-hidden-group", ["a", "b", "c", "d"], ["d", "c", "b", "a"], False),
            ("partly-hidden-direct", None, ["a"], True),
            ("fully-hidden-direct", None, ["a", "b"], False),
            ("public", None, [], True),
        ]
        for key, audience, hidden, keep in cases:
            doc = {"_id": key, "attachments": [key], "del": hidden}
            if audience is not None:
                doc["audience"] = audience
            self.db.msg_msg.insert_one(doc)
            self.coll.insert_one({"_id": key, "audience": "msg/room", "parent": key, "expiresAt": at})
        worker.cleanup(self.db)
        self.assertEqual(set(self.coll.distinct("_id")), {key for key, _, _, keep in cases if keep})

    def test_only_current_approved_profile_picture_replaces_previous(self):
        self.db.user4.insert_one({"_id": "alice", "enabled": True, "picture": "previous"})
        def stage(key):
            self.coll.insert_one({**draft(png(), "picture"), "_id": key, "owner": "alice",
                                  "audience": "profile/alice", "policy": screen.POLICY, "state": "checking",
                                  "nextCheck": worker.now(), "expiresAt": worker.now()})
            self.db.user4.update_one({"_id": "alice"}, {"$set": {"pendingPicture": key}})
            return worker.claim(self.coll)
        stale, latest = stage("stale"), stage("latest")
        def current():
            return self.db.user4.find_one({"_id": "alice"})["picture"]
        with patch.object(screen, "malware", return_value="test-signatures"), patch.object(screen, "post_json", return_value=general()), patch.dict(os.environ, ScannerTest.env):
            worker.finish(self.coll, stale)
            self.assertEqual(current(), "previous")
            worker.finish(self.coll, latest)
            self.assertEqual(current(), "latest")
            denied = stage("denied")
            with patch.object(screen, "post_json", return_value=general(True)):
                worker.finish(self.coll, denied)
            self.assertEqual(current(), "latest")
            kid = stage("kid")
            self.db.user4.update_one({"_id": "alice"}, {"$set": {"kid": True}})
            worker.finish(self.coll, kid)
            self.assertEqual(current(), "latest")
        worker.cleanup(self.db)
        self.assertIsNotNone(self.coll.find_one({"_id": "latest"}))
        self.assertIsNone(self.coll.find_one({"_id": "stale"}))

    def test_restricted_fixture_vaults_once_and_never_becomes_readable(self):
        at = worker.now()
        data = png()
        self.coll.insert_one({**draft(data, "sample.png"), "_id": "sample", "owner": "author",
            "audience": "msg/bob", "policy": screen.POLICY, "state": "checking", "nextCheck": at,
            "expiresAt": at})
        with patch.object(worker, "screen", side_effect=screen.Restricted):
            self.assertEqual(worker.finish(self.coll, worker.claim(self.coll)), "restricted")
        worker.cleanup(self.db)
        vault = self.db.test_restricted_vault
        vault.insert_one({"_id": "sample", "sourceDigest": "different"})
        with self.assertRaises(DuplicateKeyError):
            worker.vault_restricted(self.db, vault)
        self.assertEqual(bytes(self.coll.find_one({"_id": "sample"})["bytes"]), data)
        vault.delete_one({"_id": "sample"})
        worker.vault_restricted(self.db, vault)
        worker.vault_restricted(self.db, vault)
        self.assertEqual(vault.count_documents({}), 1)
        self.assertEqual(bytes(vault.find_one()["original"]), data)
        ordinary = self.coll.find_one({"_id": "sample"})
        self.assertTrue(ordinary["hold"] and ordinary["vaulted"])
        self.assertNotIn("bytes", ordinary)
        self.assertNotIn("parent", ordinary)
        self.assertIsNone(worker.claim(self.coll))

    def test_erased_messages_release_references_without_releasing_held_or_restricted_data(self):
        at = worker.now()
        message = {"_id": "parent", "user": "former", "attachments": ["draft"], "audience": ["former", "peer"]}
        self.db.msg_msg.insert_one(message)
        row = {"_id": "draft", "state": "ready", "owner": "former", "parent": "parent",
               "audience": "msg/room", "expiresAt": at - timedelta(days=2)}
        self.assertTrue(worker.referenced(self.db, row))
        self.db.msg_msg.update_one({"_id": "parent"}, {"$set": {"deletedAt": at, "text": ""}})
        self.assertFalse(worker.referenced(self.db, row))
        self.coll.insert_many([row, {**row, "_id": "held", "hold": True},
                               {**row, "_id": "restricted", "state": "restricted"}])
        worker.cleanup(self.db)
        self.assertEqual(set(self.coll.distinct("_id")), {"held", "restricted"})

    def test_outage_reclaim_stale_verdict_cleanup_and_no_publication(self):
        at = worker.now()
        self.coll.insert_one({**draft(b"hello", "notes.txt"), "_id":"draft", "policy":screen.POLICY,
            "state":"checking", "audience":"msg/other", "nextCheck":at, "expiresAt":at})
        first = worker.claim(self.coll)
        self.assertIsNone(worker.claim(self.coll))
        self.coll.update_one({"_id":"draft"}, {"$set":{"nextCheck":at}})
        second = worker.claim(self.coll)
        with patch.object(worker, "screen", side_effect=TimeoutError):
            self.assertFalse(worker.finish(self.coll, first))
            self.assertEqual(worker.finish(self.coll, second), "retry")
        self.assertEqual(self.db.msg_msg.count_documents({}), 0)
        self.coll.update_one({"_id":"draft"}, {"$set":{"state":"checking", "nextCheck":at}})
        with patch.object(worker, "screen", return_value=screen.Checked(b"hello","text/plain",{})):
            self.assertEqual(worker.finish(self.coll, worker.claim(self.coll)), "ready")
        self.assertEqual(self.db.msg_thread.count_documents({}), 0)
        self.coll.update_one({"_id":"draft"}, {"$set":{"parent":"message"}})
        self.db.msg_msg.insert_one({"_id":"message", "attachments":["draft"]})
        worker.cleanup(self.db)
        self.assertIsNotNone(self.coll.find_one({"_id":"draft"}))
        self.coll.update_one({"_id":"draft"}, {"$set":{"expiresAt":at, "evidenceUntil":at + timedelta(days=1)}})
        self.db.msg_msg.update_one({"_id":"message"}, {"$set":{"deletedAt":at}})
        worker.cleanup(self.db)
        self.assertIsNotNone(self.coll.find_one({"_id":"draft"}))
        self.coll.update_one({"_id":"draft"}, {"$set":{"evidenceUntil":at}})
        worker.cleanup(self.db)
        self.assertIsNone(self.coll.find_one({"_id":"draft"}))
