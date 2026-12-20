"""External robustness check on a separate range of high-play Lichess puzzles."""

import argparse
import csv
import json
import subprocess
from pathlib import Path

import pandas as pd

from ..model import assess


def evaluate(development, holdout):
    cmd = ["node", str(Path(__file__).with_name("chess.mjs")), development, holdout]
    with subprocess.Popen(cmd, stdout=subprocess.PIPE, encoding="utf-8") as process:
        try:
            for line in process.stdout:
                data = json.loads(line)
                assessment = assess(data["trace"])
                yield {
                    "id": data["id"],
                    "mate": int(assessment.terminal),
                    "moves": len(assessment.turns),
                    "legal": assessment.turns[0].legal,
                    "rank_input": assessment.difficulty,
                    "rating": data["rating"],
                    "plays": data["plays"],
                    "first_surprise": assessment.turns[0].surprise,
                    "peak_surprise": max(t.surprise for t in assessment.turns),
                    "sum_surprise": sum(t.surprise for t in assessment.turns),
                    "cumulative": assessment.components.cumulative,
                    "no_sacrifice": assessment.difficulty
                    - assessment.components.sacrifice,
                    "no_pressure": assessment.difficulty
                    - assessment.components.pressure,
                }
            if process.wait():
                raise RuntimeError("Chess replay failed")
        finally:
            if process.poll() is None:
                process.kill()


def metrics(df):
    # Center midrank percentiles separately in each exact length x finish stratum.
    # Singleton strata contribute zero to both sums of squares.
    cols = [c for c in df if c not in {"id", "mate", "moves", "plays"}]
    groups = df.groupby(["mate", "moves"])
    ranks = groups[cols].rank(pct=True)
    centered = ranks - ranks.groupby([df["mate"], df["moves"]]).transform("mean")
    rho = df[["moves", "rank_input", "rating"]].rank().corr().rating
    fixed = centered.corr().rating
    print(
        len(df),
        "median plays",
        df.plays.median(),
        "rho",
        round(rho.rank_input, 3),
        "length",
        round(rho.moves, 3) if df.moves.nunique() > 1 else "constant",
        "matched",
        round(fixed.rank_input, 3),
        "matched legal count",
        round(fixed.legal, 3),
    )
    return fixed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "development", help="First Lichess frame range, used to exclude overlaps"
    )
    parser.add_argument(
        "holdout", help="Separate later complete frames starting at a frame boundary"
    )
    parser.add_argument(
        "--output", type=Path, help="Optional new CSV of analysis results"
    )
    args = parser.parse_args()
    rows = list(evaluate(args.development, args.holdout))
    if args.output:
        with args.output.open("x", encoding="utf-8", newline="") as out:
            writer = csv.DictWriter(out, list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
    df = pd.DataFrame(rows)
    mates = df[df.mate == 1]
    comparisons = {}
    for name, subset in [
        ("All", df),
        ("Mates", mates),
        ("Mate in 1", mates[mates.moves == 1]),
        ("Mate in 2", mates[mates.moves == 2]),
        ("Mate in 3+", mates[mates.moves >= 3]),
        ("Other", df[df.mate == 0]),
    ]:
        print(name, end=" ")
        comparisons[name] = metrics(subset)
    print("Within-length and finish rank correlations")
    print(pd.DataFrame(comparisons).drop(index="rating").round(3).to_string())


if __name__ == "__main__":
    main()
