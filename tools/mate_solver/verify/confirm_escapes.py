#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Reconstruct and independently verify the exact first defense in a timed observation."""

import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys


def claims(corpus, observations):
    cases = json.loads(corpus.read_text(encoding="utf-8-sig"))
    by_id = {case["id"]: case for case in cases}
    if len(by_id) != len(cases):
        raise ValueError("Duplicate corpus ID")
    observed = set()
    with observations.open(encoding="utf-8-sig") as rows:
        for line in rows:
            row = json.loads(line)
            key = row["id"]
            case = by_id[key]
            if key in observed:
                raise ValueError("Expected one observation per case, duplicate " + key)
            observed.add(key)
            if row.get("noMate") is None:
                continue
            best = row.get("best")
            if (row.get("proof") is not True or row.get("ok") is not False
                    or row["noMate"] != case["remaining"] or not row.get("pv")
                    or row["pv"][0] != best or not re.fullmatch(r"[a-i][0-9][a-i][0-9]", best or "")):
                raise ValueError("Inconsistent bounded escape claim " + key)
            history = case.get("source") or case if row.get("mode") == "application" else case
            yield "\t".join([key, history["fen"], " ".join(history["moves"]), str(case["remaining"]), best])
    print("Corpus entries", len(cases), "observations", len(observed), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bin", type=Path, required=True, help="Directory of the two escape binaries")
    parser.add_argument("--output", type=Path, required=True, help="New output directory")
    parser.add_argument("--nodes", type=int, default=5000000, help="Offline cap for each solver invocation")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--cases", type=Path, help="Five-column escape cases TSV")
    group.add_argument("--corpus", type=Path, help="Timed playback corpus JSON")
    parser.add_argument("--observations", type=Path, help="Single-run playback observations JSONL")
    args = parser.parse_args()
    if bool(args.corpus) != bool(args.observations):
        parser.error("--corpus and --observations are required together")
    if args.nodes < 1:
        parser.error("--nodes must be positive")
    source = (args.cases.read_text(encoding="utf-8-sig").splitlines() if args.cases
              else list(claims(args.corpus, args.observations)))
    if not source:
        raise ValueError("No bounded escape claims to check")
    args.output.mkdir(parents=True, exist_ok=False)
    cases = args.output / "cases.tsv"
    cases.write_text("\n".join(source) + "\n", encoding="utf-8", newline="\n")
    proofs = args.output / "certificates.tsv"
    results = args.output / "checked.tsv"
    suffix = ".exe" if os.name == "nt" else ""
    export = args.bin / ("escape-export" + suffix)
    check = args.bin / ("escape-check" + suffix)
    print("Reconstructing", len(source), "defenses", flush=True)
    with cases.open("rb") as inp, proofs.open("xb") as out:
        subprocess.run([export, str(args.nodes)], stdin=inp, stdout=out, check=True)
    with cases.open("rb") as inp, results.open("xb") as out:
        status = subprocess.run([check, proofs], stdin=inp, stdout=out)
    if status.returncode not in (0, 2):
        status.check_returncode()
    return status.returncode


if __name__ == "__main__":
    sys.exit(main())
