"""Replay every additional accepted line, including divergent solver prefixes."""

import hashlib
import json
from trace import run

from inventory import WORK, read_inventory


def signature():
    return hashlib.sha256((WORK / "chosen.json").read_bytes()).hexdigest()


if __name__ == "__main__":
    rows = read_inventory()
    entries = json.loads((WORK / "chosen.json").read_text())

    def lines():
        for e in entries:
            r = rows[e["id"]]
            for i, sol in enumerate(r["playback"]["solutions"][1:], 1):
                yield e["id"] + "-" + str(i), r["fen"], [r["line"].split()[0], *sol]

    run("alt", lines())
    (WORK / "branch-key").write_text(signature())
