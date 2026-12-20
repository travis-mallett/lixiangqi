"""Keep only public puzzle strength fields from the same dated snapshot."""

import gzip
import hashlib
import json
import struct

from inventory import INVENTORY, WORK, read_inventory

# isort: split
# The inventory module initializes the checkout’s local Python package path.
from bson import BSON


def records(stream):
    while header := stream.read(4):
        length = struct.unpack("<i", header)[0]
        if length == -1:
            return
        assert 5 <= length < 30000000
        yield header + stream.read(length - 4)


archive = INVENTORY.with_name("mongo.archive.gz")
manifest = json.loads(INVENTORY.with_name("manifest.json").read_bytes())
with archive.open("rb") as handle:
    assert (
        hashlib.file_digest(handle, "sha256").hexdigest()
        == manifest["files"][archive.name]
    )
needed = read_inventory()
out = {}
with gzip.open(archive, "rb") as stream:
    assert stream.read(4) == bytes.fromhex("6de29981")
    for _ in records(stream):
        pass
    while header := next(records(stream), None):
        section = BSON(header).decode()
        if section["collection"] == "puzzle2_puzzle" and section["EOF"]:
            break
        for doc in records(stream):
            if section["collection"] == "puzzle2_puzzle":
                p = BSON(doc).decode()
                if (pid := p["_id"]) in needed:
                    assert not p.get("retired") and p["fen"] == needed[pid]["fen"]
                    out[pid] = [int(p["glicko"]["r"]), p["plays"], p["glicko"]["d"]]
assert out.keys() == needed.keys(), len(out)
print(
    len(out),
    "ratings,",
    sum(x[2] < 110 for x in out.values()),
    "with deviation below 110",
)
(WORK / "strength.json").write_text(json.dumps(out))
