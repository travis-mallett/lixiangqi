import hashlib
import json
import os
import tempfile
import unittest
from datetime import UTC, datetime
from pathlib import Path

from tools.environment_data.remote import retention_command
from tools.environment_data.retention import rotate, rotate_server
from tools.environment_data.snapshot import PREVIEW_DATABASE, REQUIRED, build_manifest


class RetentionTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.data = Path(tmp.name).resolve()
        exports = self.data / "production-snapshots"
        backups = self.data / "preview-backups"
        self.sources, self.copies = [], []
        for i in range(6):
            # Deliberately reverse UUID order relative to creation time.
            source = exports / f"{90 - i:032x}"
            backup = backups / f"{80 - i:032x}"
            source.mkdir(parents=True)
            backup.mkdir(parents=True)
            for name in REQUIRED:
                (source / name).write_bytes(b"export")
            meta = build_manifest(source, source.name)
            meta["createdAt"] = datetime(2026, 1, i + 1, tzinfo=UTC).isoformat()
            (source / "manifest.json").write_text(json.dumps(meta))
            (backup / "mongo.archive.gz").write_bytes(b"backup")
            marker = backup / "manifest.json"
            marker.write_text(
                json.dumps(
                    {
                        "database": PREVIEW_DATABASE,
                        "sha256": hashlib.sha256(b"backup").hexdigest(),
                    }
                )
            )
            os.utime(marker, (1000000000 + i, 1000000000 + i))
            self.sources.append(source)
            self.copies.append(backup)
        self.active = self.sources[-1].name
        (exports / "current.json").write_text(json.dumps({"snapshotId": self.active}))
        preview = self.data / "preview-environment"
        preview.mkdir()
        (preview / "state.json").write_text(
            json.dumps(
                {
                    "snapshotId": self.active,
                    "source": str(self.sources[-1]),
                    "backup": str(self.copies[-1]),
                }
            )
        )

    def test_keeps_three_including_current_and_one_rollback_archive(self):
        self.assertEqual(rotate(self.data, self.active, dry_run=True), 8)
        self.assertTrue(all(p.exists() for p in self.sources + self.copies))
        self.assertEqual(rotate(self.data, self.active), 8)
        self.assertEqual([p for p in self.sources if p.exists()], self.sources[-3:])
        self.assertEqual([p for p in self.copies if p.exists()], self.copies[-1:])
        self.assertEqual(rotate(self.data, self.active), 0)

    def test_server_only_cleans_recognized_stale_interrupted_captures(self):
        root = self.sources[0].parent
        for folder in self.sources:
            (folder / "export_snapshot.js").touch()
        stale, recent, custom = (root / (c * 32) for c in "abc")
        for folder in (stale, recent, custom):
            folder.mkdir()
            for name in (
                "online.archive.gz",
                "capture_online.sh",
                "export_snapshot.js",
            ):
                (folder / name).touch()
            if folder == custom:
                (folder / "notes").touch()
            if folder != recent:
                for path in [folder, *folder.iterdir()]:
                    os.utime(path, (1000000000, 1000000000))
        self.assertEqual(rotate_server(root, self.active), 4)
        self.assertFalse(stale.exists())
        self.assertTrue(recent.exists())
        self.assertTrue(custom.exists())
        self.assertEqual([p for p in self.sources if p.exists()], self.sources[-3:])

    def test_corrupt_retained_server_copy_aborts_before_any_delete(self):
        (self.sources[-2] / "puzzle-inventory.json").write_bytes(b"bad")
        with self.assertRaises(ValueError):
            rotate_server(self.sources[0].parent, self.active)
        self.assertTrue(all(p.exists() for p in self.sources))

    def test_server_command_uses_capture_lock_and_only_sibling_exports(self):
        command = retention_command("/opt/site", self.active)
        self.assertTrue(command.startswith("flock -n /opt/site.data.lock python3 -c "))
        self.assertTrue(command.endswith(f"/opt/site-snapshots {self.active} --server"))
        with self.assertRaises(ValueError):
            retention_command("/opt/../site", self.active)

    def test_keeps_active_even_if_clock_moves_back(self):
        marker = self.copies[-1] / "manifest.json"
        os.utime(marker, (999999999, 999999999))
        rotate(self.data, self.active)
        self.assertTrue(marker.is_file())

    def test_unmanaged_files_and_incomplete_captures_are_preserved(self):
        extra = self.copies[0] / "native-schema"
        extra.mkdir()
        partial = self.sources[0]
        (partial / "manifest.json").unlink()
        rotate(self.data, self.active)
        self.assertTrue(extra.is_dir())
        self.assertTrue((partial / "mongo.archive.gz").is_file())

    def test_wrong_refresh_or_corruption_blocks_both_rotations(self):
        with self.assertRaises(ValueError):
            rotate(self.data, self.sources[0].name)
        (self.copies[-1] / "mongo.archive.gz").write_bytes(b"truncated")
        with self.assertRaises(ValueError):
            rotate(self.data, self.active)
        self.assertTrue(all(p.exists() for p in self.sources + self.copies))

    def test_launcher_rotates_only_after_health_check(self):
        launcher = Path("scripts/windows/Start-Lixiangqi.ps1").read_text(
            encoding="utf-8"
        )
        self.assertLess(
            launcher.index("if (-not $websiteReady)"),
            launcher.index("-m tools.environment_data.retention"),
        )
