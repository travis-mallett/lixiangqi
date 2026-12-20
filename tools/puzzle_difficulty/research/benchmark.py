"""Cold-process benchmark and deterministic whole-file coverage check."""

import argparse
import csv
import hashlib
import json
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from ..replay import ROOT


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "input", type=Path, help="Unrated positions in JSON Lines format"
    )
    parser.add_argument("--jobs", type=int, default=4)
    parser.add_argument("--runs", type=int, default=3)
    args = parser.parse_args()
    if args.runs < 1 or args.jobs < 1:
        parser.error("runs and jobs must be positive")
    with args.input.open(encoding="utf-8-sig") as stream:
        ids = [
            str(row.get("id", i))
            for i, row in enumerate(
                (json.loads(line) for line in stream if line.strip()), 1
            )
        ]
    elapsed = []
    digest = None
    for i in range(args.runs):
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp) / "predictions.csv"
            cmd = [
                sys.executable,
                "-m",
                "tools.puzzle_difficulty",
                "--input",
                str(args.input.resolve()),
                "--output",
                str(output),
                "--jobs",
                str(args.jobs),
            ]
            start = time.perf_counter()
            subprocess.run(cmd, cwd=ROOT, check=True)
            elapsed.append(time.perf_counter() - start)
            with output.open(encoding="utf-8") as stream:
                rows = list(csv.DictReader(stream))
            if [r["id"] for r in rows] != ids or not all(
                50 <= int(r["estimatedElo"]) <= 3000 for r in rows
            ):
                raise RuntimeError("Rows missing, misordered or out of range")
            current = hashlib.sha256(output.read_bytes()).hexdigest()
            if digest is not None and current != digest:
                raise RuntimeError("Inconsistent predictions across runs")
            digest = current
            print(f"Run {i + 1} took {elapsed[-1]:.2f}s, SHA-256 {digest}", flush=True)
    rate = len(ids) / statistics.median(elapsed)
    print(
        f"{len(ids)} rows, {args.jobs} rule workers, {rate:.1f} puzzles/s, {32000 / rate:.1f}s per 32,000"
    )


if __name__ == "__main__":
    main()
