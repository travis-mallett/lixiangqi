"""Optional aggregate diagnostic of the proposed distractor, with fixed weights."""

from __future__ import annotations

from ..model import Candidate, assess
from ..replay import inventory, replay


def credit(moves, response, key):
    """Average over random tie breaks for a simple ordering rule."""
    best = max(map(key, moves))
    tied = [c.move for c in moves if key(c) == best]
    return (response in tied) / len(tied)


def compare(trace, response):
    root = trace["root"]
    accepted = {branch["move"] for branch in root["branches"]}
    if response in accepted:
        # The rules may have found an unlisted immediate checking mate.
        return None
    other = [Candidate(*c) for c in root["choices"] if c[0] not in accepted]
    if response not in {c.move for c in other}:
        raise ValueError("Recorded response is illegal on the replayed board")
    predicted = assess(trace).turns[0].strongest_alternative
    return {
        "uniform": 1 / len(other),
        "checks_first": credit(other, response, lambda c: (c.check, c.captured > 0)),
        "checks_value": credit(other, response, lambda c: (c.check, c.captured)),
        "top": int(predicted == response),
    }


def report(sample):
    import numpy as np

    if sample.empty:
        return
    scores = sample[["uniform", "checks_first", "checks_value", "top"]]
    # Paired comparison keeping all positions from one game component together.
    clusters, labels = sample.cluster.factorize()
    rng = np.random.default_rng(8723)
    differences = scores.top.to_numpy()[:, None] - scores.iloc[:, :3].to_numpy()
    draws = []
    for _ in range(2000):
        w = rng.exponential(size=len(labels))[clusters]
        draws.append(w @ differences / w.sum())
    print(
        len(sample),
        "positions,",
        len(labels),
        "clusters",
        scores.mean().round(4).to_dict(),
        "paired 95% intervals vs each baseline",
        np.quantile(draws, [0.025, 0.975], axis=0).round(4).tolist(),
    )


def audit_rivals(data, test):
    import pandas as pd

    # Only the supplied board and accepted starts enter replay. Condition on
    # departures *after* the first-move score has already been defined.
    selected = {r.id: r for r in test.itertuples() if not r.hit}
    if not selected:
        print("No test departures")
        return
    requests = (
        {**p, "solutions": [line[:1] for line in p["solutions"]]}
        for p in inventory(data)
        if p["id"] in selected
    )
    comparisons = []
    omitted = 0
    for key, trace in replay(requests):
        row = selected[key]
        result = compare(trace, row.response)
        if result is None:
            omitted += 1
            continue
        comparisons.append({**result, "source": row.source, "cluster": row.cluster})
    print("Test departures", len(selected), "additional mates excluded", omitted)
    if len(comparisons) + omitted != len(selected):
        raise ValueError("Missing test departure")
    if not comparisons:
        return
    frame = pd.DataFrame(comparisons)
    report(frame)
    for source, sample in frame.groupby("source"):
        print(source, end=" ")
        report(sample)
