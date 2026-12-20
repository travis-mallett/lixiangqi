import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path


@unittest.skipUnless(os.name == "nt", "exercises Windows PowerShell 5.1")
class PreviewCleanupTest(unittest.TestCase):
    def test_stop_only_removes_both_job_trees_without_touching_other_files(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            launcher = root / "scripts/windows/Start-Lixiangqi.ps1"
            launcher.parent.mkdir(parents=True)
            shutil.copyfile(Path(__file__).parents[1] / launcher.name, launcher)
            builds = [root, root / ".runtime/lila-ws"]
            scratch = root / ".tools/lila-ws"
            for build in [*builds, scratch]:
                jobs = build / "target/bg-jobs/old"
                jobs.mkdir(parents=True)
                (jobs / "copy.jar").touch()
                (build / "target/keep.jar").touch()

            # Isolate the real StopOnly path from processes on the test host.
            subprocess.run(
                [
                    "powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command",
                    "function Get-NetTCPConnection {}\n"
                    "function Get-CimInstance {}\n"
                    "function Stop-Process { throw 'Unexpected process cleanup' }\n"
                    "& ./scripts/windows/Start-Lixiangqi.ps1 -StopOnly",
                ],
                cwd=root,
                check=True,
            )
            for build in builds:
                self.assertFalse((build / "target/bg-jobs").exists())
                self.assertTrue((build / "target/keep.jar").is_file())
            self.assertTrue((scratch / "target/bg-jobs/old/copy.jar").is_file())
