"""Keep three verified exports and one local rollback copy.

This module also runs standalone via SSH under the capture lock. Only the
local entry point imports the rest of the application.
"""

import argparse
import hashlib
import json
import re
import stat
import time
from datetime import datetime
from pathlib import Path

EXPORT_LIMIT = 3
PAYLOAD = {"mongo.archive.gz", "native-games.jsonl", "puzzle-inventory.json"}
SCRIPTS = {"capture_online.sh", "export_snapshot.js"}
STALE_SECONDS = 24 * 60 * 60


def _linked(path):
    info = path.lstat()
    return stat.S_ISLNK(info.st_mode) or bool(
        getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
    )


def _read(path):
    if _linked(path):
        raise ValueError(f"Refusing linked file {path}")
    return json.loads(path.read_text(encoding="utf-8"))


def _folders(store, *, backups=False):
    if store.resolve() != store.absolute() or _linked(store):
        raise ValueError(f"Refusing linked storage: {store}")
    for folder in store.iterdir():
        if (
            not re.fullmatch("[0-9a-f]{32}", folder.name)
            or _linked(folder)
            or not folder.is_dir()
        ):
            continue
        paths = list(folder.iterdir())
        if all(
            not _linked(p)
            and (p.is_file() or (backups and p.name == "native-schema" and p.is_dir()))
            for p in paths
        ):
            yield folder, {p.name for p in paths}


def _verify(folder, checksums):
    if not (folder / "mongo.archive.gz").stat().st_size:
        raise ValueError(f"Empty archive in {folder}")
    for name, expected in checksums.items():
        with (folder / name).open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
                raise ValueError(f"Invalid checksum in {folder}/{name}")


def _exports(store, active, *, server=False):
    entries = []
    stale = []
    for folder, names in _folders(store):
        if server and "manifest.json" not in names:
            # Failed online captures may still contain the intermediate oplog dump.
            if SCRIPTS <= names <= SCRIPTS | PAYLOAD | {"online.archive.gz"}:
                newest = max(p.stat().st_mtime for p in [folder, *folder.iterdir()])
                if time.time() - newest > STALE_SECONDS:
                    stale.append((folder, names))
            continue
        payload = names - SCRIPTS if server else names
        if payload != PAYLOAD | {"manifest.json"}:
            continue
        meta = _read(folder / "manifest.json")
        if (
            meta["snapshotId"] != folder.name
            or meta["schemaVersion"] != 1
            or meta["origin"] != "production"
            or set(meta["files"]) != PAYLOAD
        ):
            raise ValueError(f"Snapshot identity mismatch in {folder}")
        entries.append((datetime.fromisoformat(meta["createdAt"]), folder, names, meta))
    entries.sort(reverse=True)
    retained = entries[:EXPORT_LIMIT]
    if active not in [folder.name for _, folder, _, _ in retained]:
        raise ValueError("Active snapshot missing or superseded")
    if len({meta["productionOrigin"] for _, _, _, meta in entries}) != 1:
        raise ValueError("Mixed production origins")
    for _, folder, _, meta in retained:
        _verify(folder, meta["files"])
    return [(folder, names) for _, folder, names, _ in entries[EXPORT_LIMIT:]] + stale


def _remove(expired, *, dry_run=False):
    size = 0
    for folder, names in expired:
        if (
            _linked(folder.parent)
            or _linked(folder)
            or {p.name for p in folder.iterdir()} != names
        ):
            raise ValueError(f"Archive changed during cleanup: {folder}")
        for name in names:
            path = folder / name
            if _linked(path) or not path.is_file():
                raise ValueError(f"Unexpected archive member: {path}")
            size += path.stat().st_size
        if not dry_run:
            # Never recursively delete a directory or any unexpected files.
            for name in names:
                (folder / name).unlink()
            folder.rmdir()
    print(
        f"Preview retention {'would remove' if dry_run else 'removed'} {len(expired)} folders ({size / 2**20:.2f} MiB)"
    )
    return len(expired)


def rotate(data, snapshot_id, *, dry_run=False):
    from .snapshot import PREVIEW_DATABASE

    data = Path(data).absolute()
    exports = data / "production-snapshots"
    backups = data / "preview-backups"
    preview = data / "preview-environment"
    if _linked(preview):
        raise ValueError("Refusing linked preview storage")
    state = _read(preview / "state.json")
    pointer = exports / "current.json"
    backup = Path(state["backup"])
    if (
        not re.fullmatch("[0-9a-f]{32}", snapshot_id)
        or state["snapshotId"] != snapshot_id
        or Path(state["source"]) != exports / snapshot_id
        or backup.parent != backups
        or not re.fullmatch("[0-9a-f]{32}", backup.name)
    ):
        raise ValueError("Preview state does not match the snapshot store")
    expired = _exports(exports, snapshot_id)
    verified = False
    for folder, names in _folders(backups, backups=True):
        # A backup can also contain separate migration recovery records.
        if not {"manifest.json", "mongo.archive.gz"} <= names:
            continue
        meta = _read(folder / "manifest.json")
        if meta["database"] != PREVIEW_DATABASE:
            raise ValueError(f"Unexpected backup database in {folder}")
        if folder == backup:
            _verify(folder, {"mongo.archive.gz": meta["sha256"]})
            verified = True
        elif names == {"manifest.json", "mongo.archive.gz"}:
            expired.append((folder, names))
    if (
        not verified
        or _read(pointer)["snapshotId"] != snapshot_id
        or _read(preview / "state.json") != state
    ):
        raise ValueError("Preview state changed or recovery backup unavailable")
    return _remove(expired, dry_run=dry_run)


def rotate_server(store, snapshot_id, *, dry_run=False):
    return _remove(_exports(store, snapshot_id, server=True), dry_run=dry_run)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data", type=Path)
    parser.add_argument("snapshot_id")
    parser.add_argument("--server", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    if args.server:
        if args.data.parent != Path("/opt") or not args.data.name.endswith(
            "-snapshots"
        ):
            parser.error("Expected a preview export store under /opt")
        rotate_server(args.data, args.snapshot_id, dry_run=args.dry_run)
    else:
        rotate(args.data, args.snapshot_id, dry_run=args.dry_run)
