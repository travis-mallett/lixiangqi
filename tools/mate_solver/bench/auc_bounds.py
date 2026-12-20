# SPDX-License-Identifier: GPL-3.0-or-later
"""Sharp bounds for unweighted binary ROC AUC with missing labels."""

from collections.abc import Sequence
from math import isfinite


def _midranks(scores: Sequence[float]) -> list[int]:
    """Double each one-based midrank so all intermediate sums are integers."""
    order = sorted(range(len(scores)), key=scores.__getitem__)
    ranks = [0] * len(order)
    i = 0
    while i < len(order):
        j = i + 1
        while j < len(order) and scores[order[j]] == scores[order[i]]:
            j += 1
        for k in range(i, j):
            ranks[order[k]] = i + j + 1
        i = j
    return ranks


def auc_bounds(
    labels: Sequence[int | None],
    scores: Sequence[float],
    reference: Sequence[float] | None = None,
) -> tuple[float, float] | None:
    """Bound AUC, or candidate AUC minus reference AUC on the same labels.

    Scores increase toward label 1. Each None may independently be 0 or 1.
    Ties receive half credit. Exclude completions with only one class and
    return None if no completion has both. These bounds describe ambiguity
    in the supplied sample. They do not quantify sampling uncertainty.
    """
    n = len(labels)
    if any(y not in (0, 1, None) for y in labels):
        raise ValueError("Expected labels 0, 1 or None")
    for series in (scores, reference):
        if series is not None and (len(series) != n or not all(map(isfinite, series))):
            raise ValueError("Expected one finite score per label")

    ranks = _midranks(scores)
    if reference is not None:
        ranks = [a - b for a, b in zip(ranks, _midranks(reference), strict=True)]
    pending = sorted(r for r, y in zip(ranks, labels) if y is None)
    positives = sum(1 for y in labels if y == 1)
    least = most = sum(r for r, y in zip(ranks, labels) if y == 1)

    # Given k positive unknowns, both AUC denominators are fixed. Choose
    # the k smallest or largest ranks, or rank differences for paired AUC.
    lower, upper = 1.0, -1.0
    for k in range(len(pending) + 1):
        if k:
            least += pending[k - 1]
            most += pending[-k]
        p = positives + k
        denominator = 2 * p * (n - p)
        if denominator:
            offset = p * (p + 1) if reference is None else 0
            lower = min(lower, (least - offset) / denominator)
            upper = max(upper, (most - offset) / denominator)
    return (lower, upper) if lower <= upper else None
