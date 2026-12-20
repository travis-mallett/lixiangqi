"""Install pinned BBP Pairings and license files for x86-64 hosts."""
import argparse
import hashlib
import io
from pathlib import Path
import tarfile
import urllib.request
import zipfile

VERSION = "v6.0.0"
ARCHIVES = {
    "windows": ("zip", "d2bfc61cbd291a5458f18adccb43b19b6f1be40a9c0cc86a5142b605298dc0d7"),
    "linux": ("tar.gz", "bffd2d5a4dc9d86eb3d9886339e8ca446d88683f77559f0889ea0d2040e7d827"),
}


def install(platform: str, destination: Path):
    extension, digest = ARCHIVES[platform]
    name = f"bbpPairings-{VERSION}-x86_64-pc-{platform}.{extension}"
    cache = Path(__file__).resolve().parents[2] / ".runtime" / name
    if cache.exists():
        data = cache.read_bytes()
    else:
        url = f"https://github.com/BieremaBoyzProgramming/bbpPairings/releases/download/{VERSION}/{name}"
        with urllib.request.urlopen(url, timeout=60) as response:
            data = response.read()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"Incorrect SHA-256 for {name}")
    if not cache.exists():
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_bytes(data)
    destination.mkdir(parents=True, exist_ok=True)
    stream = io.BytesIO(data)
    with (zipfile.ZipFile(stream) if extension == "zip" else tarfile.open(fileobj=stream)) as archive:
        for filename in ("bbpPairings.exe", "LICENSE.txt", "Apache-2.0.txt", "README.txt"):
            entry = f"bbpPairings-{VERSION}/{filename}"
            contents = archive.read(entry) if extension == "zip" else archive.extractfile(entry).read()
            target = destination / filename
            if not target.exists() or target.read_bytes() != contents:
                target.write_bytes(contents)
    (destination / "bbpPairings.exe").chmod(0o755)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("platform", choices=ARCHIVES)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    install(args.platform, args.destination)
