"""Capture production state over SSH. There is deliberately no upload-data action."""

from __future__ import annotations

import argparse
import json
import os
import posixpath
import re
import shlex
import tempfile
import uuid
from collections import deque
from pathlib import Path

from .snapshot import capture, verify_snapshot


def run_remote(client, command: str, *, timeout=1800):
    """Stream combined output and retain a bounded diagnostic tail on failure."""
    with client.get_transport().open_session(timeout=30) as channel:
        channel.settimeout(timeout)
        channel.set_combine_stderr(True)
        channel.exec_command(command)
        tail = deque(maxlen=40)
        with channel.makefile("r") as output:
            for line in output:
                print(line, end="", flush=True)
                tail.append(line)
        code = channel.recv_exit_status()
        if code:
            detail = "".join(tail).strip() or "No remote diagnostic output."
            raise RuntimeError(f"production snapshot failed (exit {code}): {detail}")


def capture_command(remote: str, staging: str, snapshot_id: str, origin: str) -> str:
    if (
        not re.fullmatch(r"[0-9a-f]{32}", snapshot_id)
        or not remote.startswith("/opt/")
        or posixpath.normpath(remote) != remote
        or staging != remote + "-snapshots/" + snapshot_id
    ):
        raise ValueError("invalid production snapshot path")
    q = shlex.quote
    manifest_code = """import datetime,hashlib,json,pathlib,sys
r=pathlib.Path(sys.argv[1]); files={}
for name in ('mongo.archive.gz','native-games.jsonl','puzzle-inventory.json'):
 h=hashlib.sha256()
 with (r/name).open('rb') as f:
  for chunk in iter(lambda:f.read(1048576),b''): h.update(chunk)
 files[name]=h.hexdigest()
(r/'manifest.json').write_text(json.dumps(dict(schemaVersion=1,snapshotId=sys.argv[2],origin='production',productionOrigin=sys.argv[3],createdAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),files=files)),encoding='utf-8')
"""
    body = (
        f"set -e; cd {q(remote)}; "
        f"if [ -f {q(remote + '.operation.json')} ]; then python3 -c "
        + q(
            "import json,sys; assert json.load(open(sys.argv[1]))['phase']=='open', 'deployment recovery is pending'"
        )
        + f" {q(remote + '.operation.json')}; fi; "
        + f"timeout --signal=TERM 1500 bash {q(staging + '/capture_online.sh')} {q(staging)} {q(snapshot_id)} {q(origin)}; "
        + f"python3 -c {q(manifest_code)} {q(staging)} {q(snapshot_id)} {q(origin)}"
    )
    return f"flock -n {q(remote + '.data.lock')} sh -c {q(body)}"


def retention_command(remote: str, snapshot_id: str, *, dry_run=False) -> str:
    if not re.fullmatch(r"/opt/[A-Za-z0-9_-]+", remote) or not re.fullmatch(
        r"[0-9a-f]{32}", snapshot_id
    ):
        raise ValueError("invalid preview retention target")
    # Run the same verifier as local retention without installing code on the host.
    script = Path(__file__).with_name("retention.py").read_text(encoding="utf-8")
    command = [
        "flock",
        "-n",
        remote + ".data.lock",
        "python3",
        "-c",
        script,
        remote + "-snapshots",
        snapshot_id,
        "--server",
    ]
    if dry_run:
        command.append("--dry-run")
    return shlex.join(command)


def connect(deployment_root: Path, server: str):
    import paramiko

    credentials = {}
    for line in (
        (deployment_root / "authorized_keys.txt")
        .read_text(encoding="utf-8")
        .splitlines()
    ):
        if ":" in line:
            key, value = line.split(":", 1)
            credentials[key.strip()] = value.strip()
    if not credentials.get("username") or not credentials.get("password"):
        raise ValueError("deployment credentials are not configured")
    client = paramiko.SSHClient()
    client.load_system_host_keys()
    # A production data copy must not silently trust an unknown SSH host.
    client.set_missing_host_key_policy(paramiko.RejectPolicy())
    client.connect(
        server,
        username=credentials["username"],
        password=credentials["password"],
        look_for_keys=False,
        allow_agent=False,
        timeout=30,
    )
    return client


def refresh(
    destination: Path, deployment_root: Path, server: str, remote: str, origin: str
) -> Path:
    sid = uuid.uuid4().hex
    staging = remote + "-snapshots/" + sid
    destination.mkdir(parents=True, exist_ok=True)
    with connect(deployment_root, server) as client:
        run_remote(client, "umask 077; mkdir -p " + shlex.quote(staging))
        with client.open_sftp() as sftp:
            for name in ("export_snapshot.js", "capture_online.sh"):
                # Bash scripts must use LF even on Windows checkouts.
                with sftp.open(staging + "/" + name, "w") as target:
                    target.write(
                        Path(__file__).with_name(name).read_text(encoding="utf-8")
                    )
        run_remote(client, capture_command(remote, staging, sid, origin))
        with tempfile.TemporaryDirectory(prefix="download-", dir=destination) as tmp:
            with client.open_sftp() as sftp:
                for name in (
                    "manifest.json",
                    "mongo.archive.gz",
                    "native-games.jsonl",
                    "puzzle-inventory.json",
                ):
                    print(f"Downloading {name}…", flush=True)
                    sftp.get(staging + "/" + name, str(Path(tmp) / name))
            print("Verifying downloaded snapshot…", flush=True)
            verify_snapshot(Path(tmp))
            completed = destination / sid
            capture(Path(tmp), completed)
            pointer = destination / "current.json.partial"
            pointer.write_text(json.dumps({"snapshotId": sid}) + "\n", encoding="utf-8")
            os.replace(pointer, destination / "current.json")
            run_remote(client, retention_command(remote, sid))
            return completed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--destination", type=Path, required=True)
    parser.add_argument("--deployment-root", type=Path, required=True)
    parser.add_argument("--server", default="144.126.147.80")
    parser.add_argument("--remote", default="/opt/lixiangqi-beta")
    parser.add_argument("--origin", default="https://lixiangqi.com")
    args = parser.parse_args()
    print(
        refresh(
            args.destination,
            args.deployment_root,
            args.server,
            args.remote,
            args.origin,
        )
    )


if __name__ == "__main__":
    main()
