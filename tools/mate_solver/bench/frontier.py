# SPDX-License-Identifier: GPL-3.0-or-later
"""Can any one cut on a fixed mate score separate both outcomes by a deadline?

An optimistic upper bound answers the calibration question even with
unresolved labels. This diagnostic cannot select a gameplay threshold.
"""

from collections import Counter
from itertools import groupby


def _limits(w, l, cw, cl, positive, negative, missing):
    """Worst and best min(win recall, loss recall) across label assignments.

    Both observed classes must exist. Missing forecasts are incorrect on
    either label. For a fixed threshold, relabelling an observed unknown
    call to agree with its forecast cannot hurt either class. Adding a
    correct member increases one recall and removing a miss increases the
    other. The remaining choice is how many missing calls are wins.
    """
    worst = min(cw / (w + negative + missing), cl / (l + positive + missing))
    a, b = cw + positive, cl + negative
    x, y = w + positive, l + negative
    # One recall decreases monotonically with i and the other increases.
    # Check the nearest integers to their crossing, clamped to the domain.
    cross = (a * (y + missing) - b * x) // (a + b) if a + b else 0
    left = min(missing, max(0, cross))
    right = min(missing, left + 1)
    best = max(min(a / (x + i), b / (y + missing - i)) for i in (left, right))
    return worst, best


def ceilings(rows):
    """Each pair is (verified label or None, timely probability or None).

    Score ties stay together. The fixed 0.5 test uses the same observations
    and the same cost for abstention. Maximizing on this sample deliberately
    gives the predictor an advantage. None of these maxima is an estimate
    of out-of-sample performance or carries a binomial confidence interval.
    """
    available = []
    total = Counter()
    for truth, p in rows:
        if truth not in (0, 1, None) or (p is not None and not 0 <= p <= 1):
            raise ValueError("bad outcome or probability")
        total[truth] += 1
        if p is not None:
            available.append((p, truth))
    w, l = total[1], total[0]
    result = dict(half_known=None, half_worst=None, half_best=None,
                  oracle_known=None, oracle_robust=None, oracle_best=None)
    if not w or not l:
        return result
    known = Counter(y for p, y in available)
    # Move the threshold from above every score down through whole tie groups.
    # At the initial point all available entries predict a loss.
    cw, cl = 0, known[0]
    plus, minus, miss = 0, known[None], total[None] - known[None]
    top = [0., 0., 0.]
    def assess():
        now = (min(cw / w, cl / l), *_limits(w, l, cw, cl, plus, minus, miss))
        for i, value in enumerate(now):
            top[i] = max(top[i], value)
        return now

    at_half = assess()
    ordered = sorted(available, key=lambda x: x[0], reverse=True)
    for score, group in groupby(ordered, key=lambda x: x[0]):
        for _, truth in group:
            if truth == 1:
                cw += 1
            elif truth == 0:
                cl -= 1
            else:
                plus += 1
                minus -= 1
        value = assess()
        if score >= .5:
            at_half = value
    return dict(zip(result, (*at_half, *top), strict=True))
