"""Exercise the release wrapper without Docker or any application data."""

from pathlib import Path
import os
import shutil
import subprocess
import tempfile
import unittest

SOURCE = Path(__file__).resolve().parents[1] / "20261224_ranked_openings.sh"
BASH = shutil.which("bash") if os.name != "nt" else r"C:\Program Files\Git\bin\bash.exe"

# A shell function takes precedence over any real Docker installation.
FIXTURE = r"""
docker() {
  case "$*" in
    *schema_migration.findOne*) cat state ;;
    *getCollectionInfos*) echo 1 ;;
    *mongodump*)
      echo dump >> events
      if [ "$FAIL" = dump ]; then printf broken; else echo original | gzip; fi ;;
    *"RankedOpeningMigration preview"*) echo preview >> events ;;
    *"RankedOpeningMigration apply"*)
      test -f "${PWD}-ranked-openings-v1.pending"
      (cd ../release-ranked-openings-v1.???????? && sha256sum -c SHA256SUMS)
      echo apply >> events
      if [ "$FAIL" = apply ]; then return 1; fi
      echo complete > state ;;
    *) echo "Unexpected deployment command" >&2; return 1 ;;
  esac
}
. ./repair.sh
"""


@unittest.skipUnless(BASH and Path(BASH).is_file(), "requires Bash")
class RankedOpeningGateTest(unittest.TestCase):
    def test_originals_must_verify_before_apply_and_second_run_is_inert(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "release"
            root.mkdir()
            (root / "repair.sh").write_bytes(SOURCE.read_bytes())
            (root / "state").write_text("missing")
            events = root / "events"
            pending = root.with_name("release-ranked-openings-v1.pending")

            def run(fail=""):
                return subprocess.run(
                    [BASH, "-c", FIXTURE], cwd=root, env={**os.environ, "FAIL": fail},
                    capture_output=True, text=True, timeout=30,
                )

            self.assertNotEqual(run("dump").returncode, 0)
            self.assertEqual(events.read_text().splitlines(), ["preview", "dump"])
            self.assertFalse(pending.exists())
            # Keep the corrupt backup separate from the next simulated release.
            next(root.parent.glob("release-ranked-openings-v1.????????")).rename(root.parent / "corrupt")
            self.assertNotEqual(run("apply").returncode, 0)
            self.assertTrue(pending.exists())
            self.assertEqual(events.read_text().splitlines()[2:], ["preview"] + ["dump"] * 9 + ["apply"])
            original = next(root.parent.glob("release-ranked-openings-v1.????????"))
            manifest = (original / "SHA256SUMS").read_bytes()
            original.rename(root.parent / "interrupted")
            success = run()
            self.assertEqual(success.returncode, 0, success.stderr)
            self.assertEqual((root.parent / "interrupted" / "SHA256SUMS").read_bytes(), manifest)
            before = events.read_bytes()
            self.assertEqual(run().returncode, 0)
            self.assertEqual(events.read_bytes(), before)
