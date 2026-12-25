"""Exercise push-local-live packaging, ordering, rollback guard, and recovery for puzzle stats migration."""

from importlib.util import module_from_spec, spec_from_file_location
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

DEPLOYMENT = Path(
    os.environ.get(
        "LIXIANGQI_DEPLOYMENT_ROOT",
        Path(__file__).resolve().parents[4] / "lixiangqi-beta-deployment",
    )
)
MIGRATION_SOURCE = Path(__file__).resolve().parents[1] / "20261128_puzzle_stats_v1.sh"


@unittest.skipUnless((DEPLOYMENT / "push_transport.py").exists(), "neighboring deployment checkout required")
class PuzzleStatsDeploymentTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = spec_from_file_location("puzzle_stats_test_transport", DEPLOYMENT / "push_transport.py")
        cls.transport = module_from_spec(spec)
        spec.loader.exec_module(cls.transport)

    def test_migration_script_uses_lf_line_endings_and_backs_up_affected_collections(self):
        raw = MIGRATION_SOURCE.read_bytes()
        self.assertNotIn(b"\r\n", raw, "Shell migration script must use LF line endings")
        text = raw.decode("utf-8")
        self.assertIn("lila.puzzle.PuzzleStatsMigration", text)
        self.assertIn("replay preview", text)
        self.assertIn("replay apply", text)
        self.assertIn("history4 puzzle2_user_stats schema_migration", text)
        self.assertIn("SHA256SUMS", text)
        self.assertIn("-puzzle-stats-v1.pending", text)

    def test_release_packages_and_validates_puzzle_stats_migration(self):
        source = (DEPLOYMENT / "push-local-live.ps1").read_text(encoding="utf-8-sig")
        self.assertIn("$PuzzleStatsMigration", source)
        self.assertIn("20261128_puzzle_stats_v1.sh", source)
        self.assertIn("migrations\\puzzle-stats-v1.sh", source)
        self.assertIn("Packaged puzzle stats migration differs from source", source)

    def test_activation_runs_puzzle_stats_under_writer_gate_before_commit(self):
        transport = self.transport
        plan = transport.changed_services({transport.PUZZLE_STATS_SCRIPT}, set())
        command = transport.activation_command("/opt/lixiangqi", plan)
        stop_writers = command.index("docker compose stop lila lila-ws explorer pikafish-worker")
        variant_step = command.index(f"sh {transport.VARIANT_PRODUCT_SCRIPT}")
        puzzle_step = command.index(f"sh {transport.PUZZLE_STATS_SCRIPT}")
        committed = command.rindex("committed")
        self.assertLess(stop_writers, variant_step)
        self.assertLess(variant_step, puzzle_step)
        self.assertLess(puzzle_step, committed)

    def test_rollback_guards_puzzle_stats_pending_and_checks_contract_equality(self):
        transport = self.transport
        code_rb = transport.code_rollback_command("/opt/lixiangqi")
        self.assertIn(transport.PUZZLE_STATS_SCRIPT, code_rb)
        rb = transport.rollback_command("/opt/lixiangqi")
        self.assertIn("Puzzle stats migration requires forward recovery", rb)
        self.assertIn(transport.puzzle_stats_pending("/opt/lixiangqi"), rb)

    def test_recovery_finishes_forward_when_puzzle_stats_pending(self):
        bash = shutil.which("bash") or "C:/Program Files/Git/bin/bash.exe"
        if not Path(bash).is_file():
            self.skipTest("Bash required")
        with tempfile.TemporaryDirectory() as temporary:
            remote = Path(temporary) / "site"
            remote.mkdir()
            (remote / "migrations").mkdir()
            for name in ("correspondence-ranks-v1.sh", "variant-product-v1.sh", "ranked-openings-v1.sh",
                         "puzzle-stats-v1.sh", "puzzle-ratings-v1.sh"):
                (remote / "migrations" / name).write_text(f"echo ran:{name}\n", encoding="utf-8", newline="\n")
            Path(str(remote) + ".operation.json").write_text('{"phase":"gated"}')
            Path(self.transport.puzzle_stats_pending(remote.as_posix())).touch()
            with patch.object(self.transport, "journal_command", return_value=":; "), \
                 patch.object(self.transport, "start_committed_command", return_value="echo writers-started; "), \
                 patch.object(self.transport, "rollback_command", return_value="echo UNSAFE-ROLLBACK; "):
                command = self.transport.recovery_command(remote.as_posix())
            script = Path(temporary) / "recover.sh"
            script.write_text("docker() { :; }; " + command, encoding="utf-8", newline="\n")
            result = subprocess.run([bash, str(script)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 20, result.stderr)
            ratings = result.stdout.index("ran:puzzle-ratings-v1.sh")
            self.assertLess(result.stdout.index("ran:ranked-openings-v1.sh"), ratings)
            self.assertLess(result.stdout.index("ran:puzzle-stats-v1.sh"), ratings)
            self.assertLess(ratings, result.stdout.index("writers-started"))
            self.assertNotIn("UNSAFE-ROLLBACK", result.stdout)


if __name__ == "__main__":
    unittest.main()
