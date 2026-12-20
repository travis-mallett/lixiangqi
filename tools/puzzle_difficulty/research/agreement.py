"""Measure aggregate agreement with one recorded move, conditional on strata."""

import numpy as np
import pandas as pd

STRATA = ["source", "finish", "length"]


def concordance(frame):
    # Mann-Whitney U for whether a departure received the higher estimate.
    groups = frame.groupby(STRATA)
    ranks = groups.score.rank()
    counts = groups.hit.agg(["size", "sum"])
    hits = counts["sum"]
    misses = counts["size"] - hits
    pairs = (hits * misses).sum()
    if not pairs:
        return None
    u = ranks[frame.hit == 0].sum() - (misses * (misses + 1) / 2).sum()
    return round(float(u / pairs), 3)


def summarize(frame, repetitions=2000):
    """Standardize quartile gaps by stratum size, keeping same-game clusters together."""
    result = {
        "total": len(frame),
        "games": frame.game.nunique(),
        "clusters": frame.cluster.nunique(),
        "concordance": concordance(frame),
    }
    groups = frame.groupby(STRATA)
    sizes = groups.score.transform("size")
    ranks = (groups.score.rank() - 0.5) / sizes
    included = (sizes >= 20) & ((ranks <= 0.25) | (ranks >= 0.75))
    sample = frame.loc[included].copy()
    sample["hard"] = (ranks[included] >= 0.75).astype(int)
    sample["size"] = sizes[included]
    sample = sample[sample.groupby(STRATA).hard.transform("nunique") == 2]
    if sample.empty:
        return result
    stratum = sample.groupby(STRATA).ngroup()
    mix = sample.groupby(STRATA)["size"].first().to_numpy()
    mix = mix / mix.sum()
    # Two bins per stratum, ordered easy then hard. Keep the thresholds fixed.
    bins = (stratum * 2 + sample.hard).to_numpy()
    clusters, keys = pd.factorize(sample.cluster)
    hits = sample.hit.to_numpy()

    def rates(weights):
        row_weights = weights[clusters]
        fractions = np.bincount(bins, row_weights * hits) / np.bincount(
            bins, row_weights
        )
        return mix @ fractions.reshape(-1, 2)

    low, high = rates(np.ones(len(keys)))
    # Exponential cluster multipliers avoid empty bins in small strata.
    rng = np.random.default_rng(91205)
    differences = []
    for _ in range(repetitions):
        easy, hard = rates(rng.exponential(size=len(keys)))
        differences.append(easy - hard)
    result.update(
        strata=len(mix),
        quartile_counts=np.bincount(sample.hard).tolist(),
        easy_match=round(float(low), 4),
        hard_match=round(float(high), 4),
        gap=round(float(low - high), 4),
        interval=np.quantile(differences, [0.025, 0.975]).round(4).tolist(),
    )
    return result
