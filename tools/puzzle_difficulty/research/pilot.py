"""Prepare a balanced, blinded human validation set. This collects no responses."""

from __future__ import annotations

import argparse
import csv
import json
import random
from collections import Counter, defaultdict
from pathlib import Path

from tools.xiangqi_data.puzzle_mining.position import FenState, puzzle_root_fen

from .catalog import canonical

# Fixed-length blocks keep the short/long composition of all forms identical.
STRATA = [("terminal", n) for n in (1, 2, 3, 4, 5, 7)] + [("open", n) for n in (2, 3)]


def design(reviews, positions):
    rng = random.Random(1172026)
    blocks = defaultdict(list)
    seen = set()
    for row in positions:
        item = reviews[row["id"]]
        stratum = (item["finish"], int(item["solverMoves"]))
        if stratum not in STRATA:
            continue
        board = FenState(row["fen"])
        board.push(row["setup"])
        key = canonical(board)
        if key in seen:
            continue
        seen.add(key)
        blocks[stratum].append(
            {
                "id": row["id"],
                "fen": puzzle_root_fen(board.fen()),
                "solutions": row["solutions"],
                "estimatedElo": int(item["estimatedElo"]),
                "finish": stratum[0],
                "moves": stratum[1],
            }
        )

    cells = []
    for stratum in STRATA:
        group = blocks[stratum]
        rng.shuffle(group)
        group.sort(key=lambda r: r["estimatedElo"])
        for q in range(4):
            cell = group[q * len(group) // 4 : (q + 1) * len(group) // 4]
            cells.append([{**r, "quartile": q + 1} for r in rng.sample(cell, 8)])

    key = [row for cell in cells for row in cell]
    rng.shuffle(key)
    for n, row in enumerate(key, 1):
        row["code"] = f"X{n:03d}"

    # Four independent partitions into eight forms give overlap between forms.
    # Each participant gets one item per cell and never sees the same board twice.
    prompts = []
    for partition in range(4):
        for cell in cells:
            rng.shuffle(cell)
        for index in range(8):
            form = [cell[index] for cell in cells]
            rng.shuffle(form)
            for order, item in enumerate(form, 1):
                prompts.append(
                    [1 + partition * 8 + index, order, item["code"], item["fen"]]
                )
    if set(Counter(p[2] for p in prompts).values()) != {4} or len(key) != 256:
        raise RuntimeError("Unbalanced validation design")
    return prompts, key


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "catalog", type=Path, help="Raw JSONL from research.catalog --export"
    )
    parser.add_argument("review", type=Path, help="Estimator --review CSV")
    parser.add_argument(
        "directory", type=Path, help="A new directory for the validation files"
    )
    args = parser.parse_args()
    with args.review.open(encoding="utf-8") as stream:
        reviews = {r["id"]: r for r in csv.DictReader(stream)}
    with args.catalog.open(encoding="utf-8") as stream:
        prompts, key = design(reviews, map(json.loads, stream))

    args.directory.mkdir(parents=True, exist_ok=False)
    with (args.directory / "forms.csv").open(
        "x", encoding="utf-8", newline=""
    ) as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(["form", "order", "code", "solverFen"])
        writer.writerows(prompts)
    with (args.directory / "answer-key.jsonl").open(
        "x", encoding="utf-8", newline="\n"
    ) as stream:
        for item in key:
            print(json.dumps(item, separators=(",", ":")), file=stream)
    print("Created", len(key), "distinct positions in", len(prompts) // 32, "forms")


if __name__ == "__main__":
    main()
