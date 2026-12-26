"""Verified, append-only migration snapshots. Keep the recovery key on a separate private mount."""

from __future__ import annotations

import hashlib
import json
import os
import stat
import struct
import uuid
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath

import bson
from bson import json_util
from bson.raw_bson import RawBSONDocument
from nacl import bindings as sodium

HEADER = sodium.crypto_secretstream_xchacha20poly1305_HEADERBYTES
END = sodium.crypto_secretstream_xchacha20poly1305_TAG_FINAL
BLOCK = 1024 * 1024
DISPOSABLE = {".git", ".runtime", "tmp", "temp", "shm", "build", "dist", "out", "target", "node_modules", "releases"}
MAGIC = b"LXQ-snapshot-v1\n"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def private_path(path: Path, *, file=False):
    require(path.is_absolute() and path.resolve(strict=True) == path, "Use a canonical absolute private path")
    require(not any(p.lower() in DISPOSABLE for p in path.parts), "Disposable destination refused")
    require(not any((p / ".git").exists() for p in [path, *path.parents]), "Git destination refused")
    require(not path.is_relative_to(Path(__file__).resolve().parents[2]), "Source tree destination refused")
    info = path.stat()
    require(stat.S_ISREG(info.st_mode) if file else stat.S_ISDIR(info.st_mode), "Unexpected path type")
    if os.name == "posix":
        require(info.st_uid == os.geteuid() and not info.st_mode & 0o077, "Require private ownership and permissions")
    if file:
        require(info.st_nlink == 1 and info.st_size == 32, "A separate 32-byte recovery key is required")
    return path


def key_bytes(path, root):
    private_path(path, file=True)
    require(not path.is_relative_to(root), "Store the recovery key outside the backup tree")
    return path.read_bytes()


def sync_directory(path):
    if os.name == "posix":
        fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)


def fingerprint(entries):
    digest = hashlib.sha256()
    for name, data in entries:
        digest.update(bson.encode({"file": name, "data": data}))
    return digest.hexdigest()


def collection_entries(collection, transform=None):
    """Stream exact BSON including fields unknown to the migration, plus options and indexes."""
    name = collection.name
    info = {"options": collection.options(), "indexes": list(collection.list_indexes())}
    yield f"mongo/{name}.metadata.json", json_util.dumps(
        info, json_options=json_util.CANONICAL_JSON_OPTIONS, sort_keys=False
    ).encode()
    stream = collection.with_options(codec_options=bson.CodecOptions(document_class=RawBSONDocument))
    path = f"mongo/{name}.bson"
    yield path, b""
    with stream.find({}, sort=[("_id", 1)], batch_size=8) as cursor:
        for doc in cursor:
            item = doc.raw if transform is None else transform(doc.raw)
            if item is not None:
                yield path, item


def file_entries(path, name):
    with path.open("rb") as stream:
        require(stat.S_ISREG(os.fstat(stream.fileno()).st_mode), "Unexpected snapshot file type")
        yield name, b""
        while data := stream.read(BLOCK):
            yield name, data


def create(root, key_file, purpose, plan, source):
    """Create a fresh encrypted stream, authenticate every record and compare it to a fresh source scan."""
    private_path(root)
    key = key_bytes(key_file, root)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    folder = root / f"{purpose}-{stamp}-{uuid.uuid4().hex}"
    folder.mkdir(mode=0o700)
    sync_directory(root)
    archive = folder / "source.enc"
    state = sodium.crypto_secretstream_xchacha20poly1305_state()
    header = sodium.crypto_secretstream_xchacha20poly1305_init_push(state, key)
    digest = hashlib.sha256()
    with archive.open("xb") as out:
        def put(data):
            digest.update(data)
            out.write(data)

        def send(data, tag=0):
            record = sodium.crypto_secretstream_xchacha20poly1305_push(state, data, tag=tag)
            put(struct.pack(">I", len(record)))
            put(record)

        put(MAGIC + header)
        send(json.dumps({"purpose": purpose, **plan}, sort_keys=True).encode())
        for name, data in source():
            send(bson.encode({"file": name, "data": data}))
        send(b"", END)
        out.flush()
        os.fsync(out.fileno())
    with (folder / "SHA256SUMS").open("x", encoding="ascii", newline="\n") as manifest:
        manifest.write(f"{digest.hexdigest()}  source.enc\n")
        manifest.flush()
        os.fsync(manifest.fileno())
    sync_directory(folder)
    verified = inspect(folder, key_file, purpose)
    require(verified == {"purpose": purpose, **plan}, "Backup plan mismatch")
    require(fingerprint(source()) == plan["before"], "Source changed while taking the backup")
    return folder


def inspect(folder, key_file, purpose, extract_to=None):
    private_path(folder)
    key = key_bytes(key_file, folder)
    archive, manifest = folder / "source.enc", folder / "SHA256SUMS"
    for file in (archive, manifest):
        require(file.resolve(strict=True) == file and file.is_file(), "Invalid backup file")
    with archive.open("rb") as data:
        digest = hashlib.file_digest(data, "sha256").hexdigest()
    require(manifest.read_text("ascii") == f"{digest}  source.enc\n", "Backup SHA-256 mismatch")
    if extract_to is not None:
        # Fully verify before writing anything. Never merge with previous recovery files.
        inspect(folder, key_file, purpose)
        private_path(extract_to.parent)
        require(not extract_to.is_relative_to(folder), "Keep recovery output separate")
        extract_to.mkdir(mode=0o700)
    state = sodium.crypto_secretstream_xchacha20poly1305_state()
    with archive.open("rb") as data:
        require(data.read(len(MAGIC)) == MAGIC, "Unrecognized snapshot")
        sodium.crypto_secretstream_xchacha20poly1305_init_pull(state, data.read(HEADER), key)

        def receive():
            size = struct.unpack(">I", data.read(4))[0]
            require(0 < size <= 36 * BLOCK, "Invalid snapshot record")
            return sodium.crypto_secretstream_xchacha20poly1305_pull(state, data.read(size))

        raw, tag = receive()
        plan = json.loads(raw)
        require(tag == 0 and plan["purpose"] == purpose, "Unexpected snapshot purpose")
        source = hashlib.sha256()
        while True:
            raw, tag = receive()
            if tag == END:
                require(not raw and not data.read(1), "Unexpected trailing data")
                break
            require(tag == 0, "Unexpected snapshot record")
            source.update(raw)
            entry = bson.decode(raw)
            name = PurePosixPath(entry["file"])
            require(not name.is_absolute() and ".." not in name.parts and "\\" not in str(name)
                    and ":" not in str(name), "Unsafe recovery name")
            if extract_to is not None:
                target = extract_to.joinpath(*name.parts)
                target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
                with target.open("ab") as out:
                    out.write(entry["data"])
        require(source.hexdigest() == plan["before"], "Source recovery fingerprint mismatch")
        return plan
