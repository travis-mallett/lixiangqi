"""Run the pre-push hook with synthetic ref updates and no network access."""

import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


HOOK = Path(__file__).resolve().parents[1] / "pre-push"
BASH = shutil.which("bash") or "C:/Program Files/Git/bin/bash.exe"
ORIGIN = "https://github.com/travis-mallett/lixiangqi.git"
ZERO, TIP, BASE, OTHER = (digit * 40 for digit in "0123")
MASTER = "refs/heads/master"
FIX = "refs/heads/fix/socket-routing"


def update(ref=FIX, remote=None, tip=TIP, base=ZERO):
    return f"{ref} {tip} {remote or ref} {base}\n"


@unittest.skipUnless(Path(BASH).is_file(), "Git Bash is required")
class PrePushTest(unittest.TestCase):
    def check_hook(self, updates, *, approved=True, url=ORIGIN, reject=None, fail=""):
        with tempfile.TemporaryDirectory(prefix="push-guard-") as directory:
            root = Path(directory)
            # Keep Git and LFS calls local and verify the original update stream reaches LFS.
            command = root / "git"
            command.write_text(
                """#!/bin/sh
echo "$*" >> calls
if [ "$*" = "$FAIL" ]; then exit 1; fi
case "$*" in
  'merge-base --is-ancestor '*)
    [ "$3" = "$BASE" ] || [ "$FAIL" = history ] ;;
  'lfs pre-push '*) cat > received ;;
  'diff --quiet'|'diff --cached --quiet'|'fsck --no-dangling'|'lfs fsck') exit 0 ;;
  *) exit 2 ;;
esac
""", encoding="utf-8", newline="\n")
            command.chmod(0o755)
            env = {key: value for key, value in os.environ.items() if not key.startswith("GIT_")}
            env.update(BASE=BASE, FAIL=fail, LIXIANGQI_ALLOW_PUSH="1" if approved else "")
            result = subprocess.run(
                [BASH, "-c", 'PATH="$PWD:$PATH"; export PATH; exec sh "$@"',
                 "test", HOOK.as_posix(), "origin", url],
                cwd=root, env=env, input=updates.encode(), capture_output=True,
            )
            if reject is not None:
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(reject, result.stderr.decode())
                self.assertFalse((root / "received").exists())
            else:
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual((root / "received").read_text(), updates)
                self.assertEqual((root / "calls").read_text().splitlines()[-3:], [
                    "fsck --no-dangling", "lfs fsck", f"lfs pre-push origin {url}"
                ])

    def test_matching_branches(self):
        self.check_hook(update(MASTER, base=BASE))
        self.check_hook(update())
        self.check_hook(update(base=BASE), url="git@github.com:travis-mallett/lixiangqi.git")

    def test_rejects_the_entire_batch_for_an_unapproved_ref(self):
        for ref in ("refs/heads/fix", "refs/heads/fix/", "refs/heads/fixes/topic",
                    "refs/heads/main", "refs/tags/fix/topic"):
            with self.subTest(ref=ref):
                self.check_hook(update() + update(ref), reject="only master and fix/*")
        for source, target in ((MASTER, FIX), (FIX, MASTER), (FIX, FIX + "-other")):
            self.check_hook(update(source, target), reject="must match")

    def test_safeguards_apply_to_feature_branches(self):
        self.check_hook(update(), approved=False, reject="intentionally locked")
        self.check_hook(update(), url="https://example.invalid/repo.git", reject="official")
        self.check_hook(update(tip=ZERO), reject="ref deletion")
        self.check_hook(update(base=OTHER), reject="not a fast-forward")
        self.check_hook(update(), fail="history", reject="historical lishogi")
        for command in ("diff --quiet", "diff --cached --quiet"):
            self.check_hook(update(), fail=command, reject="changes remain")
        for command in ("fsck --no-dangling", "lfs fsck"):
            self.check_hook(update(), fail=command, reject="")


if __name__ == "__main__":
    unittest.main()
