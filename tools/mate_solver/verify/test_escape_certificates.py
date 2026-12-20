#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Exercise export, legal replay, alternate root and forged-certificate rejection."""

import argparse
import os
from pathlib import Path
import subprocess
import tempfile

CASES = [
    "immediate\t3k5/2P1R4/9/9/9/9/9/9/9/4K4 w - - 0 1\t\t4\te8d8",
    "drive\t3k5/9/9/9/9/9/9/9/R8/4K4 w - - 0 1\t\t4\ta1a9",
    "mate\t3k5/2P1R4/9/p8/9/9/9/9/9/4K4 b - - 0 1\t\t1\ta6a5",
    "stalemate\t3k5/4R4/9/p8/9/9/9/9/R8/4K4 b - - 0 1\t\t1\ta6a5",
]


def run(cmd, cases, expected=0, message=""):
    p = subprocess.run(cmd, input="\n".join(cases) + "\n", text=True, capture_output=True)
    if p.returncode != expected or message not in p.stderr:
        raise RuntimeError(f"Unexpected result {p.returncode}, {p.stdout}, {p.stderr}")
    return p.stdout.splitlines()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bin", type=Path, required=True)
    args = parser.parse_args()
    suffix = ".exe" if os.name == "nt" else ""
    export = args.bin / ("escape-export" + suffix)
    check = args.bin / ("escape-check" + suffix)
    records = run([export, "10000"], CASES)
    with tempfile.TemporaryDirectory() as tmp:
        file = Path(tmp) / "certificates.tsv"

        def verify(cases, proofs, expected=0, message=""):
            file.write_text("\n".join(proofs) + "\n", encoding="utf-8")
            return run([check, file], cases, expected, message)

        verify(CASES[:2], records[:2])
        # On this board playback can also prove h5g3. Reconstruct the
        # other legal defense without spending a full-tree search budget.
        alternate = ["alternative\t2bakaR2/9/9/p3N3p/5C1n1/2B1P4/9/4B4/4AK3/3A3rc b - - 0 37"
                     "\th0h3 f5e5 c9e7 e5e7\t10\th3h1"]
        verify(alternate, run([export, "1"], alternate))
        verify(CASES, records, 2, "2 unresolved")
        verify(CASES[:1], [records[0] + "a1a2"], 1, "extra certificate moves")
        verify(CASES[1:2], [records[1][:-4]], 1, "incomplete certificate")
        verify(CASES[1:2], ["drive\tforged\t0\ta1a2"], 1, "different defense")
        verify(CASES[:2], records[1::-1], 1, "identity mismatch")
        for i, kind in [(2, "mate"), (3, "stalemate")]:
            verify([CASES[i]], [kind + "\tforged\t0\ta6a5"], 1, "attack wins on the last turn")
    print("Escape certificate checks passed")


if __name__ == "__main__":
    main()
