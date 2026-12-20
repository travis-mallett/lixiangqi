"""Reproduce the Tiantian calibration, out-of-fold errors and line sensitivity."""

from __future__ import annotations

import argparse
import csv
import random
from collections import defaultdict
from dataclasses import dataclass
from itertools import combinations
from math import sqrt
from pathlib import Path
from statistics import correlation, mean, median

from .estimate import estimate_many
from .model import Assessment
from .replay import HERE
from .scale import SCALE, Scale


@dataclass(frozen=True)
class Anchor:
    key: str
    elo: int
    fen: str
    solution: str
    alternate: str
    motifs: frozenset[str]

    @property
    def length(self):
        return (len(self.solution.split()) + 1) // 2


def anchors() -> list[Anchor]:
    with (HERE / "tiantian.csv").open(encoding="utf-8") as stream:
        rows = list(csv.DictReader(stream))
    positions = {" ".join(r["fen"].split()[:2]) for r in rows}
    if len(positions) != len(rows):
        raise ValueError("Duplicate Tiantian position")
    return [
        Anchor(
            r["id"],
            int(r["elo"]),
            r["fen"],
            r["solution"],
            r["alternate"],
            frozenset(t for t in r["tags"].split(",") if not t.endswith("步杀")),
        )
        for r in rows
    ]


def replay_anchors(rows: list[Anchor]):
    # One principal line per image. Keep the other line completely separate.
    batch = (
        {"id": r.key + suffix, "fen": r.fen, "solution": line}
        for r in rows
        for suffix, line in [("", r.solution), ("-alt", r.alternate)]
        if line
    )
    result = {}
    for estimate in estimate_many(batch):
        if not estimate.assessment.terminal:
            raise ValueError(f"Unfinished Tiantian line {estimate.id}")
        result[estimate.id] = estimate.assessment
    return result


def _loss(error: float) -> float:
    # Huber loss, with errors beyond the rough Elo tolerance entering linearly.
    return error**2 if error <= 500 else 500 * (2 * error - 500)


def fit(xs, ys) -> Scale:
    """Deterministic, two-parameter grid fit. Do not adjust any decision weights."""
    points = list(zip(xs, ys, strict=True))

    def loss(scale: Scale) -> float:
        return sum(_loss(abs(scale.elo(x) - y)) for x, y in points)

    coarse = min(
        (Scale(m / 2, p / 4) for m in range(2, 33) for p in range(4, 21)),
        key=loss,
    )
    return min(
        (
            Scale(round(coarse.midpoint + i / 20, 2), round(coarse.shape + j / 20, 2))
            for i in range(-10, 11)
            for j in range(-5, 6)
            if coarse.midpoint + i / 20 >= 1 and 1 <= coarse.shape + j / 20 <= 5
        ),
        key=loss,
    )


def folds(rows: list[Anchor], hold_out_motifs=False):
    for i, held in enumerate(rows):
        yield [
            j
            for j, row in enumerate(rows)
            if j != i and not (hold_out_motifs and row.motifs & held.motifs)
        ]


def predictions(rows: list[Anchor], xs, hold_out_motifs=False, *, calibration=None):
    training = xs if calibration is None else calibration
    ys = [r.elo for r in rows]
    result = []
    for i, train in enumerate(folds(rows, hold_out_motifs)):
        y = [ys[j] for j in train]
        if xs is None:
            result.append(round(median(y)))
        else:
            scale = fit([training[j] for j in train], y)
            result.append(round(scale.elo(xs[i])))
    return result


def ranks(values):
    ties = defaultdict(list)
    for i, v in enumerate(values):
        ties[v].append(i)
    ranks = [0.0] * len(values)
    offset = 0
    for key, indices in sorted(ties.items()):
        for i in indices:
            ranks[i] = offset + (len(indices) + 1) / 2
        offset += len(indices)
    return ranks


def spearman(x, y):
    return correlation(ranks(x), ranks(y))


def concordance(x, y, strata=None):
    order = []
    for i, j in combinations(range(len(x)), 2):
        if y[i] == y[j] or (strata is not None and strata[i] != strata[j]):
            continue
        product = (x[i] - x[j]) * (y[i] - y[j])
        order.append(0.5 if product == 0 else float(product > 0))
    return mean(order), len(order)


def separation(predicted, observed):
    """Concordance at different predicted gaps. Pairs share items."""
    for low, high in [(0, 250), (250, 500), (500, 1000), (1000, 3001)]:
        directions = [
            (predicted[i] - predicted[j]) * (observed[i] - observed[j])
            for i, j in combinations(range(len(predicted)), 2)
            if low <= abs(predicted[i] - predicted[j]) < high
            and observed[i] != observed[j]
        ]
        if directions:
            yield (
                low,
                high,
                len(directions),
                sum(v > 0 for v in directions),
                directions.count(0),
            )


def rank_interval(xs, ys, samples=5000):
    """Position bootstrap conditional on the chosen rank function."""
    rng = random.Random(145)
    values = []
    for _ in range(samples):
        indices = rng.choices(range(len(xs)), k=len(xs))
        x, y = [xs[i] for i in indices], [ys[i] for i in indices]
        if len(set(x)) > 1 and len(set(y)) > 1:
            values.append(spearman(x, y))
    values.sort()
    return tuple(round(values[int(p * len(values))], 3) for p in (0.025, 0.975))


def errors(ys, predictions):
    ae = [abs(y - p) for y, p in zip(ys, predictions, strict=True)]
    return {
        "n": len(ae),
        "mae": round(mean(ae), 1),
        "median": median(ae),
        "rmse": round(sqrt(mean(d**2 for d in ae)), 1),
        "within250": sum(e <= 250 for e in ae),
        "within500": sum(e <= 500 for e in ae),
    }


def validate(rows: list[Anchor], scores: dict[str, Assessment], output: Path | None):
    x = [scores[r.key].difficulty for r in rows]
    base = [scores[r.key].base_difficulty for r in rows]
    y = [r.elo for r in rows]
    lengths = [r.length for r in rows]
    # Retain the Tiantian calibration. Evaluate the mixed-training adjustment
    # out of fold without refitting it away on composed examples.
    scale = fit(base, y)
    print("Fitted scale", scale, "matches estimator", scale == SCALE)
    held = predictions(rows, x, calibration=base)
    grouped = predictions(rows, x, True, calibration=base)
    print("Fixed curve", errors(y, [round(scale.elo(v)) for v in x]))
    length = predictions(rows, lengths)
    for label, estimate in [
        ("Train median", predictions(rows, None)),
        ("Length only", length),
        ("Hold out board", held),
        ("Hold out motifs", grouped),
        ("Length by motif", predictions(rows, lengths, True)),
    ]:
        print(label, errors(y, estimate))
    for low, high in [(0, 250), (250, 1250), (1250, 2000), (2000, 3001), (1500, 3001)]:
        indices = [i for i in range(len(rows)) if low <= y[i] < high]
        if indices:
            print(
                f"[{low}, {high})",
                errors([y[i] for i in indices], [held[i] for i in indices]),
            )
    print("Rank rho", round(spearman(x, y), 3), rank_interval(x, y))
    print(
        "Board and motif holdout rho",
        round(spearman(held, y), 3),
        round(spearman(grouped, y), 3),
    )
    print("Board holdout concordance", concordance(held, y))
    print("Board holdout at equal length", concordance(held, y, lengths))
    print("Gaps (min, exclusive max, pairs, correct, ties)", list(separation(held, y)))
    for cutoff in [250, 1250]:
        selected = [i for i, value in enumerate(y) if value >= cutoff]
        sx, sy = [x[i] for i in selected], [y[i] for i in selected]
        print(
            "Rank above",
            cutoff,
            len(selected),
            round(spearman(sx, sy), 3),
            rank_interval(sx, sy),
        )
    print("Length rho", round(spearman(lengths, y), 3))
    print(
        "Pair concordance", concordance(x, y), "same length", concordance(x, y, lengths)
    )
    print("Length concordance", concordance(lengths, y))
    alt = [scores.get(r.key + "-alt", scores[r.key]).difficulty for r in rows]
    print("Alternative line rho", round(spearman(alt, y), 3))
    diffs = [
        abs(round(scale.elo(a)) - round(scale.elo(b)))
        for r, a, b in zip(rows, x, alt)
        if r.alternate
    ]
    if diffs:
        print(
            "Line sensitivity (n, median, max)", len(diffs), median(diffs), max(diffs)
        )
    clean = [i for i, r in enumerate(rows) if "困毙" not in r.motifs and r.key != "T39"]
    print(
        "Without finish / repetition ambiguity",
        len(clean),
        round(spearman([x[i] for i in clean], [y[i] for i in clean]), 3),
    )
    print(
        "Largest absolute board holdout errors",
        sorted(
            [(r.key, r.elo, p, p - r.elo) for r, p in zip(rows, held)],
            key=lambda data: -abs(data[-1]),
        )[:8],
    )
    if output:
        with output.open("x", encoding="utf-8", newline="") as stream:
            writer = csv.writer(stream, lineterminator="\n")
            writer.writerow(
                [
                    "id",
                    "tiantianElo",
                    "solverMoves",
                    "estimatedElo",
                    "boardHoldoutElo",
                    "boardError",
                    "motifHoldoutElo",
                    "lengthHoldoutElo",
                    "alternateElo",
                ]
            )
            for i, r in enumerate(rows):
                writer.writerow(
                    [
                        r.key,
                        y[i],
                        lengths[i],
                        round(scale.elo(x[i])),
                        held[i],
                        held[i] - y[i],
                        grouped[i],
                        length[i],
                        round(scale.elo(alt[i])) if r.alternate else "",
                    ]
                )
    return scale


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, help="Create a new per-puzzle CSV")
    args = parser.parse_args()
    rows = anchors()
    fitted = validate(rows, replay_anchors(rows), args.output)
    if fitted != SCALE:
        raise SystemExit("Calibration has changed. Review the new fit and scale.py.")


if __name__ == "__main__":
    main()
