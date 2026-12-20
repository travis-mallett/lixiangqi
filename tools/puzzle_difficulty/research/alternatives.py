"""How much does omitting accepted lines change the initial ordering?"""

from __future__ import annotations

import argparse
import csv
import json
from collections import Counter
from pathlib import Path
from statistics import mean, median

from ..estimate import estimate_many
from ..replay import DEFAULT_JOBS
from ..validate import spearman


def main_lines(path: Path, starts: dict[str, int]):
    with path.open(encoding="utf-8") as stream:
        for line in stream:
            puzzle = json.loads(line)
            lines = puzzle["solutions"]
            key = puzzle["id"]
            if key in starts:
                raise ValueError(f"Duplicate ID {key}")
            starts[key] = len({moves[0] for moves in lines})
            # All callers already recover unlisted immediate checking mates.
            # The scorer sees identical data when there is just one line.
            if len(lines) > 1:
                yield {**puzzle, "solutions": lines[:1]}


def metrics(data):
    full = [r["estimatedElo"] for r in data]
    primary = [r["mainLineElo"] for r in data]
    deltas = [r["change"] for r in data]
    absolute = sorted(map(abs, deltas))
    print(
        {
            "n": len(data),
            "rho": round(spearman(full, primary), 4)
            if len(set(full)) > 1 and len(set(primary)) > 1
            else None,
            "mean_change": round(mean(deltas), 1),
            "median_absolute": median(absolute),
            "p90_absolute": absolute[(9 * len(data) - 1) // 10],
            "p95_absolute": absolute[(19 * len(data) - 1) // 20],
            "over250": sum(n > 250 for n in absolute),
            "over500": sum(n > 500 for n in absolute),
            "changes": Counter(
                "up" if x > 0 else "down" if x < 0 else "same" for x in deltas
            ),
        }
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "catalog", type=Path, help="Raw JSONL from research.catalog --export"
    )
    parser.add_argument("estimates", type=Path, help="Full-solution estimates CSV")
    parser.add_argument("--output", type=Path, help="New per-position comparison CSV")
    parser.add_argument("--jobs", type=int, default=DEFAULT_JOBS)
    args = parser.parse_args()
    with args.estimates.open(encoding="utf-8") as stream:
        full = {}
        for row in csv.DictReader(stream):
            if row["id"] in full:
                raise ValueError("Duplicate estimate")
            full[row["id"]] = int(row["estimatedElo"])
    starts = {}
    requests = list(main_lines(args.catalog, starts))
    single = (
        {r.id: r.elo for r in estimate_many(requests, jobs=args.jobs)}
        if requests
        else {}
    )
    if not starts:
        raise ValueError("Empty catalog")
    if starts.keys() != full.keys():
        raise ValueError("Position and estimate IDs do not match")
    rows = [
        {
            "id": key,
            "estimatedElo": elo,
            "mainLineElo": single.get(key, elo),
            "change": single.get(key, elo) - elo,
            "storedStarts": starts[key],
            "multipleLines": key in single,
        }
        for key, elo in full.items()
    ]
    for label, data in [
        ("All", rows),
        ("More than one stored line", [r for r in rows if r["multipleLines"]]),
        ("More than one stored first move", [r for r in rows if r["storedStarts"] > 1]),
    ]:
        if data:
            print(label, end=" ")
            metrics(data)
    if args.output:
        with args.output.open("x", encoding="utf-8", newline="") as stream:
            writer = csv.DictWriter(stream, list(rows[0]), lineterminator="\n")
            writer.writeheader()
            writer.writerows(sorted(rows, key=lambda r: -abs(r["change"])))


if __name__ == "__main__":
    main()
