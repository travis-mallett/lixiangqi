#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Audit a frozen deadline forecast by exact remaining allowance and source game.

Input is one named frame of independent labels and forecast probabilities. This
utility neither executes a search nor supplies a gameplay verdict. See ../ADJUDICATION.md
for scope, the exchangeability requirement and the label-resolution calculation.
"""

import argparse
from collections import Counter, defaultdict
from fractions import Fraction
import json
from pathlib import Path
import re

from auc_bounds import auc_bounds
from evidence import unique
from forecast import identity


def boundaries(certain, optional, a, b, ceiling):
    """Worst fully labeled split-quantile over all unknown game memberships."""
    known = Counter(certain)
    possible = Counter(optional)
    n = bad = len(certain)
    extra = len(optional)
    for score in sorted(known.keys() | possible.keys()):
        bad -= known[score]
        extra -= possible[score]
        if b * (1 + bad + extra) <= a * (1 + n + extra):
            return score
    return ceiling


def prefix(cost):
    total = [0]
    for value in sorted(cost):
        total.append(total[-1] + value)
    return total


def minimum(a, b, deficit, mandatory, unsafe_only, mixed, safe):
    """Minimum favorable row resolutions or None. Each cost is an unsafe row count.

    Clearing a mandatory game buys b. Clearing an optional unsafe game buys b-a.
    In a mixed game that action also unlocks one safe label worth a. At a fixed
    number k of cleared groups, the required safe labels depend only on how many
    cleared groups were optional. A cap on unsafe-only groups enforces availability.
    Sorted prefix costs form a convex sequence, so binary search is exact.
    """
    if deficit <= 0:
        return 0
    m, u, v = map(prefix, (mandatory, unsafe_only, mixed))
    combined = sorted([(cost, 1) for cost in unsafe_only] + [(cost, 0) for cost in mixed])
    opt = [0]
    used = [0]
    for cost, unsafe in combined:
        opt.append(opt[-1] + cost)
        used.append(used[-1] + unsafe)
    answer = None
    for k in range(len(m) + len(opt) - 1):
        if answer is not None and k >= answer:
            break
        need = (deficit - b * k + a - 1) // a
        cap = min(len(unsafe_only), safe - need)
        low = max(0, k - len(mandatory))
        high = min(k, cap + len(mixed))
        if cap < 0 or low > high:
            continue

        def cost(j):
            other = opt[j] if used[j] <= cap else u[cap] + v[j - cap]
            return m[k - j] + other + max(0, need + j)

        while low < high:
            j = (low + high) // 2
            if cost(j) <= cost(j + 1):
                high = j
            else:
                low = j + 1
        best = cost(low)
        answer = best if answer is None else min(best, answer)
    return answer


def protect(rows, target, alpha):
    """One-sided protection for target=1 (winning alternative) or 0 (loss)."""
    a, b = alpha.numerator, alpha.denominator
    ceiling = 0. if target else 1.
    # A higher score makes us more inclined to exclude the target. Use -p for
    # wins so floating subtraction cannot move a tie across a decision boundary.
    groups = defaultdict(lambda: [-2., -2., 0, 0])
    for game, y, p, _ in rows:
        if y != target and y != -1:
            continue
        slot = groups[game]
        score = -p if target else p
        if y == target:
            slot[0] = max(slot[0], score)
        else:
            slot[1] = max(slot[1], score)
            unsafe = p < .5 if target else p >= .5
            slot[2 if unsafe else 3] += 1

    known, certain, optional = [], [], []
    mandatory, unsafe_only, mixed = [], [], []
    safe = bad = 0
    for observed, hidden, risks, harmless in groups.values():
        if observed > -2:
            known.append(observed)
            certain.append(max(observed, hidden))
            permanent = observed > -.5 if target else observed >= .5
            if permanent or risks:
                bad += 1
                if not permanent:
                    mandatory.append(risks)
        else:
            optional.append(hidden)
            if risks:
                (mixed if harmless else unsafe_only).append(risks)
            else:
                safe += 1

    extra = len(mixed) + len(unsafe_only)
    deficit = b * (1 + bad + extra) - a * (1 + len(certain) + extra)
    cost = minimum(a, b, deficit, mandatory, unsafe_only, mixed, safe)
    q = boundaries(certain, optional, a, b, ceiling)
    known_q = boundaries(known, [], a, b, ceiling)
    counts = Counter(y for _, y, p, _ in rows if (-p if target else p) > q)

    return dict(certainGames=len(certain), optionalGames=len(optional),
                excludeIf="p < boundary" if target else "p > boundary",
                boundary=abs(q), knownOnlyBoundary=abs(known_q),
                excludedCorrect=counts[1 - target], excludedWrong=counts[target],
                excludedUnknown=counts[-1], optimisticRowsAtHalf=cost)


def summarize(rows, alpha):
    """Positive gain favors the candidate. Width counts differing unknown calls."""
    count = Counter()
    for _, y, p, base in rows:
        call, reference = p >= .5, base >= .5
        if y == -1:
            count["unknown"] += 1
            count["unknownWinCalls"] += call
            count["disputed"] += call != reference
        else:
            count["wins" if y else "losses"] += 1
            count["missedWins" if y else "falseWins"] += call != y
            count["fixed"] += call == y and reference != y
            count["broken"] += call != y and reference == y
        gain = [(base - t)**2 - (p - t)**2 for t in ((0, 1) if y == -1 else (y,))]
        count["brierMin"] += min(gain)
        count["brierMax"] += max(gain)
    gain = count["fixed"] - count["broken"]
    gap = count["disputed"]
    labels = [None if y < 0 else y for _, y, _, _ in rows]
    scores = [p for _, _, p, _ in rows]
    reference = [base for _, _, _, base in rows]
    keys = ("wins", "losses", "unknown", "missedWins", "falseWins", "unknownWinCalls",
            "fixed", "broken", "disputed")
    return dict(rows=len(rows), games=len({g for g, *_ in rows}), **{k: count[k] for k in keys},
                correctGain=[gain - gap, gain + gap],
                brierGain=[count["brierMin"] / len(rows), count["brierMax"] / len(rows)],
                auc=auc_bounds(labels, scores), aucGain=auc_bounds(labels, scores, reference),
                protectWin=protect(rows, 1, alpha), protectLoss=protect(rows, 0, alpha))


def require(test, message="invalid or inconsistent input"):
    if not test:
        raise ValueError(message)


def unique_fields(fields):
    result = dict(fields)
    require(len(result) == len(fields), "duplicate JSON key")
    return result


def records(path):
    with path.open(encoding="utf-8-sig") as stream:
        if path.suffix == ".json":
            array = json.load(stream, object_pairs_hook=unique_fields)
            require(isinstance(array, list))
            yield from array
        else:
            for line in stream:
                yield json.loads(line, object_pairs_hook=unique_fields)


def indexed(path):
    return unique(records(path))


def validate(case):
    fen = case["fen"].split()
    moves, turns = case["moves"], case["remaining"]
    require(len(fen) >= 2 and fen[1] in ("w", "b"))
    require(type(turns) is int and 1 <= turns <= 48)
    require(isinstance(moves, list) and moves and all(re.fullmatch(r"[a-i][0-9][a-i][0-9]", m) for m in moves))


def forecast(row, key, digest, r, cap):
    require(row["hash"] == digest)
    result, previous = None, 0
    for v in row.get("estimates", [row]):
        n = v.get("cap", v.get("ceiling"))
        require(type(n) is int and n > previous)
        previous = n
        require(v["id"] == key and v["hash"] == digest and type(v["remaining"]) is int and v["remaining"] == r)
        p, hit = v["probability"], v["alert"]
        require(type(p) in (float, int) and 0 <= p <= 1 and type(hit) is bool)
        require(not hit or p == 1, "alert probability must equal one")
        if "work" in v:
            require(type(v["work"]) is int and 0 < v["work"] <= n)
        if n == cap:
            result = (p, int(hit))
    require(result is not None, "missing requested budget")
    return result


def run(args):
    labels = indexed(args.evidence)
    probes = indexed(args.predictions)
    controls = indexed(args.reference) if args.reference else None
    groups = defaultdict(list)
    for case in records(args.corpus):
        k, game, r = case["id"], case["game"], case["remaining"]
        require(isinstance(game, str) and game.strip(), "source game is required")
        validate(case)
        digest = identity(case)
        require(case.get("hash", digest) == digest)
        ref = labels.pop(k)
        require(ref["hash"] == digest and type(ref["remaining"]) is int and ref["remaining"] == r)
        y = {"win": 1, "loss": 0, "unknown": -1}[ref["status"]]
        lo, hi = ref.get("lower", 1), ref.get("upper")
        require(type(lo) is int and 1 <= lo <= 49)
        require(hi is None or (type(hi) is int and lo <= hi <= 49))
        require((lo <= r or y == 0) and (hi is None or hi > r or y == 1))
        p, base = forecast(probes.pop(k), k, digest, r, args.nodes)
        if controls is not None:
            base, _ = forecast(controls.pop(k), k, digest, r, args.nodes)
        groups[r].append((game, y, p, base))
    require(groups and not (labels or probes or controls), "incomplete frame")
    return [dict(sample=args.sample, remaining=r, cap=args.nodes, alpha=float(args.alpha),
                 baseline="reference" if args.reference else "alert", **summarize(groups[r], args.alpha))
            for r in sorted(groups)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("corpus", "evidence", "predictions"):
        parser.add_argument("--" + arg, required=True, type=Path)
    parser.add_argument("--reference", type=Path)
    parser.add_argument("--sample", required=True)
    parser.add_argument("--nodes", type=int, required=True)
    parser.add_argument("--alpha", type=Fraction, default=Fraction(1, 100))
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if not (0 < args.alpha < 1 and args.nodes > 0):
        parser.error("require positive node budget and 0 < alpha < 1")
    try:
        out = run(args)
    except (KeyError, ValueError, TypeError, AttributeError, OverflowError) as e:
        raise SystemExit(f"Invalid input ({type(e).__name__}). Verify IDs, hashes, allowance, status and budget.") from None
    text = "".join(json.dumps(v, separators=(",", ":"), allow_nan=False) + "\n" for v in out)
    if args.output:
        with args.output.open("x", encoding="utf-8", newline="\n") as f:
            f.write(text)
    else:
        sys.stdout.write(text)


if __name__ == "__main__":
    main()
