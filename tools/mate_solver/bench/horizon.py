#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Forecast a forced mate by turn R from finished iterations of one bounded search.

This experiment has no adjudication API. Neither a forecast nor agreement
between models validates a move. Use evidence.py for independent labels.
"""

import argparse
from collections import defaultdict
import csv
import hashlib
import json
import math
from pathlib import Path
from time import perf_counter_ns

from deadline import forecast_stats, rate, summary
from evidence import unique
from forecast import identity, measure, MOVE, read_cases, run

# No board identity, future iterations, published line or solution distance.
FIELDS = ("R legal eval depth sel nodes reported dist spare outside early streak swing raw trend below "
          "mean4 spread coverage previousCp stable2 stable4 cpEra mateDelayed missing work").split()


def alert(step, turns):
    mate = -(step[6] or 0)
    return 0 < mate <= turns and len(step[7]) == 8 * mate


def value(step):
    cp, mate = step[5:7]
    if cp is not None:
        return max(-3000, min(-cp, 3000))
    return (1 if mate < 0 else -1) * (3600 - min(abs(mate), 60) * 10)


def signals(turns, defenses, trace, cap):
    """Also used on truncated saved iterations for matched-budget experiments."""
    steps = []
    for x in trace:
        if x[0] > cap:
            break
        steps.append(x)
    if not steps:
        steps.append((0, 0, 0, 0, 0, 0, None, ""))
    last = steps[-1]
    path = last[7]
    mate = -(last[6] or 0)
    prior = steps[-2] if len(steps) > 1 else last
    recent = [value(x) for x in steps[-4:]]
    streak = 0
    for row in reversed(steps):
        if row[7][:4] != path[:4]:
            break
        streak += 1
    first = next((x for x in steps if alert(x, turns)), None)
    length = len(path) // 4
    vector = [
        turns, defenses, recent[-1], last[1], last[2], last[0], mate, length, 2 * turns - length,
        int(mate > turns), int(first is not None), streak, max(recent) - min(recent), value(steps[0]),
        recent[-1] - recent[0], sum(v <= 0 for v in recent), sum(recent) / len(recent), last[2] - last[1],
        last[1] / (2 * turns), prior[5] or 0, sum(x[7][:8] == path[:8] for x in steps[-5:]),
        sum(x[7][:16] == path[:16] for x in steps[-5:]), sum((x[5] or 0) < -350 for x in steps),
        sum((x[6] or 0) < -turns for x in steps), math.log2((cap + 1) / (last[0] + 1)), math.log2(cap),
    ]
    return vector, first, path[:4] or None


def predict(forest, vector):
    score = forest["bias"]
    for tree in forest["trees"]:
        x = tree[0]
        while isinstance(x, list):
            x = tree[x[2] if vector[x[0]] <= x[1] else x[3]]
        score += x
    return 1 / (1 + math.exp(-score))


def game_key(case):
    return hashlib.sha256(("forecast-v1/" + case["game"]).encode()).hexdigest()


def join(corpus, observations):
    cases = unique(read_cases(corpus))
    if not cases:
        raise ValueError("empty frame")
    for row in read_cases(observations):
        c = cases.pop(row["id"])
        if "legal" in c:
            n = len(c["legal"])
            if n != len(set(c["legal"])) or c.setdefault("defenses", n) != n:
                raise ValueError("inconsistent defenses at " + c["id"])
        if (identity(c) != row["hash"] or row["puzzle"] is not True or row.get("sentinel") is not True
                or not 0 < c["remaining"] <= 48 or c["defenses"] < 1 or not c["game"]):
            raise ValueError("wrong observation, clock or corpus at " + c["id"])
        depth = nodes = 0
        for step in row["trace"]:
            if (not depth < step[1] or not nodes <= step[0] <= row["nodes"] or step[0] < 1
                    or (step[5] is None) == (step[6] is None) or not step[7] or len(step[7]) % 4
                    or any(not MOVE.fullmatch(step[7][i:i + 4]) for i in range(0, len(step[7]), 4))):
                raise ValueError("invalid completed step at " + c["id"])
            nodes, depth = step[:2]
        yield c, row
    if cases:
        raise ValueError("incomplete observations")


def grow(vectors, outcomes, weights):
    # The optional fitting dependencies are absent from replay and the client.
    import numpy as np
    from sklearn.ensemble import HistGradientBoostingClassifier

    if set(outcomes) != {0, 1}:
        raise ValueError("need game-disjoint training examples of both classes")
    estimator = HistGradientBoostingClassifier(learning_rate=.085, max_iter=80, max_leaf_nodes=12,
                                               max_depth=4, l2_regularization=2,
                                               early_stopping=False, random_state=981)
    estimator.fit(vectors, outcomes, sample_weight=weights)
    trees = []
    for layer in estimator._predictors:
        trees.append([
            float(n["value"]) if n["is_leaf"] else
            [int(n["feature_idx"]), float(n["num_threshold"]), int(n["left"]), int(n["right"])]
            for n in layer[0].nodes
        ])
    result = dict(bias=float(estimator._baseline_prediction[0, 0]), trees=trees, n=len(outcomes))
    if not np.allclose(estimator.predict_proba(vectors)[:, 1], [predict(result, x) for x in vectors],
                       atol=1e-10, rtol=0):
        raise ValueError("inconsistent forest export")
    return result


def train(args):
    if (not 0 < args.future or any(not 0 < cap <= args.future for cap in args.nodes)
            or args.nodes != sorted(set(args.nodes)) or not 0 <= args.constructed <= 1):
        raise ValueError("invalid checkpoints or sample weight")
    by_budget = {cap: ([], [], []) for cap in args.nodes}
    games = set()
    for corpus, observations, evidence, domain in args.input:
        if domain not in ("natural", "constructed"):
            raise ValueError("expected natural or constructed examples")
        labels = unique(read_cases(Path(evidence)))
        for c, row in join(Path(corpus), Path(observations)):
            ref = labels.pop(c["id"])
            if ref["hash"] != row["hash"] or ref["remaining"] != c["remaining"]:
                raise ValueError("inconsistent training label")
            game = game_key(c)
            if int(game[:8], 16) % 10 >= 6:
                continue
            games.add(game)
            if row["nodes"] != args.future or max(args.nodes) > row["nodes"]:
                raise ValueError("different trajectory limit")
            y = {"loss": 0, "win": 1, "unknown": None}[ref["status"]]
            weight = 1 if domain == "natural" else args.constructed
            if y is None:
                # This optional weak target never enters evaluation as a label.
                if (domain == "constructed" or not args.weak
                        or not any(alert(x, c["remaining"]) for x in row["trace"])):
                    continue
                y, weight = 1, .5
            if weight <= 0:
                continue
            for cap, (vectors, outcomes, weights) in by_budget.items():
                vector, first, _ = signals(c["remaining"], c["defenses"], row["trace"], cap)
                if first is None:
                    vectors.append(vector)
                    outcomes.append(y)
                    weights.append(weight)
        if labels:
            raise ValueError("extra training labels")
    result = dict(fields=FIELDS, trainingGames=sorted(games),
                  constructedWeight=args.constructed, weak=args.weak, future=args.future)
    if args.shared:
        # log2(cap) is a feature. Normalize repeated measurements so a
        # position contributes at most its original weight across cutoffs.
        x, y, w = ([v for data in by_budget.values() for v in data[i]] for i in range(3))
        result.update(checkpoints=args.nodes, model=grow(x, y, [a / len(args.nodes) for a in w]))
    else:
        result["models"] = {cap: grow(*data) for cap, data in by_budget.items()}
    with args.output.open("x", encoding="utf-8") as f:
        json.dump(result, f, separators=(",", ":"))


def evaluate(c, row, models):
    for cap, model in models:
        if row["nodes"] < cap:
            raise ValueError("trained budget exceeds the observation window")
        start = perf_counter_ns()
        x, first, suggested = signals(c["remaining"], c["defenses"], row["trace"], cap)
        p = 1.0 if first else predict(model, x)
        feature_ms = (perf_counter_ns() - start) / 1e6
        # Positive selections may be made immediately, negatives pay the
        # whole requested budget, including work after the last iteration.
        yield dict(id=c["id"], hash=row["hash"], remaining=c["remaining"], cap=cap, probability=p,
                   alert=first is not None, suggested=first[7][:4] if first else suggested,
                   work=first[0] if first else cap, alertMs=first[4] if first else None,
                   modelMs=feature_ms)


def model_series(spec):
    if spec["fields"] != FIELDS or ("model" in spec) == ("models" in spec):
        raise ValueError("unexpected model format")
    if "model" in spec:
        models = [(cap, spec["model"]) for cap in spec["checkpoints"]]
    else:
        models = sorted((int(k), m) for k, m in spec["models"].items())
    if (not models or models[0][0] <= 0 or models[-1][0] > spec["future"]
            or any(a[0] >= b[0] for a, b in zip(models, models[1:]))):
        raise ValueError("invalid model checkpoints")
    return models


def apply(args):
    spec = json.loads(args.model.read_text(encoding="utf-8"))
    models = model_series(spec)
    fit_games = set(spec["trainingGames"])
    with args.output.open("x", encoding="utf-8", newline="\n") as f:
        for c, row in join(args.corpus, args.observations):
            if game_key(c) in fit_games:
                raise ValueError("fit game in evaluation")
            results = list(evaluate(c, row, models))
            f.write(json.dumps(dict(id=c["id"], hash=row["hash"], estimates=results),
                               separators=(",", ":")) + "\n")


def select(estimates, threshold):
    """Choose an early forecast. Always return the last one at the ceiling."""
    if not 0 <= threshold < .5 or not estimates:
        raise ValueError("invalid stopping rule")
    for v in estimates:
        if v["alert"] or v["probability"] < threshold or v["probability"] > 1 - threshold:
            return v
    return estimates[-1]


def measured(row, turns, threshold):
    cap = row["ceiling"]
    if (cap <= 0 or row["remaining"] != turns or row["threshold"] != threshold
            or not 0 <= row["probability"] <= 1 or not 0 <= row["lastCompletedNodes"] <= cap
            or not 0 < row["checkpoint"] <= cap or type(row["alert"]) is not bool
            or (row["alert"] and (row["probability"] != 1 or row["lastCompletedNodes"] != row["checkpoint"]))
            or (not row["alert"] and not row["probes"]) or row["ms"] < 0 or not math.isfinite(row["ms"])):
        raise ValueError("invalid live measurement at " + row["id"])
    return cap, dict(truth=None, probability=row["probability"], elapsed=row["ms"],
                     alert=row["alert"], work=row["checkpoint"], probes=row["probes"])


def timing(out, rows, budgets):
    out["direct_alerts"] = sum(x["alert"] for x in rows)
    summary(out, "search_ms", [x["elapsed"] for x in rows])
    summary(out, "checkpoint", [x["work"] for x in rows])
    for status in ("win", "loss", "unknown"):
        part = [x for x in rows if x["truth"] == status]
        summary(out, status + "_ms", [x["elapsed"] for x in part])
        for budget in budgets:
            # Even a correct answer that took too long stays in the denominator.
            ready = [x for x in part if x["elapsed"] <= budget]
            tag = f"{status}_{budget:g}ms"
            rate(out, tag + "_ready", len(ready), len(part))
            if status != "unknown":
                correct = sum((x["probability"] >= .5) == (status == "win") for x in ready)
                rate(out, tag + "_correct_ready", correct, len(part))


def assess(args):
    if (not 0 <= args.threshold < .5 or (args.budgets and not args.live)
            or any(b <= 0 or not math.isfinite(b) for b in args.budgets)
            or len({f"{b:g}" for b in args.budgets}) != len(args.budgets)):
        raise ValueError("invalid threshold or timing budgets")
    truth = unique(read_cases(args.evidence))
    estimates = unique(read_cases(args.predictions))
    grouped = defaultdict(list)
    seen = set()
    for case in read_cases(args.corpus):
        key = case["id"]
        ref, row = truth.pop(key), estimates.pop(key)
        if not (ref["hash"] == row["hash"] == identity(case) and ref["remaining"] == case["remaining"]):
            raise ValueError("incompatible input " + key)
        game = (case["game"], case["remaining"])
        if game in seen:
            raise ValueError("repeated source in one cell, use a paired analysis")
        seen.add(game)
        if args.live:
            cap, result = measured(row, case["remaining"], args.threshold)
            result.update(truth=ref["status"], reply=ref.get("defenses", {}).get(row["suggested"]))
            grouped[case["remaining"], cap, "live"].append(result)
            continue
        values = row["estimates"]
        caps = [x["cap"] for x in values]
        if not values or sorted(set(caps)) != caps:
            raise ValueError("invalid cutoffs")
        seq = select(values, args.threshold)
        choices = [("adaptive", caps[-1], seq)]
        for v in values:
            if (v["id"] != key or v["hash"] != row["hash"] or v["remaining"] != case["remaining"]
                    or not 0 <= v["probability"] <= 1 or not 0 < v["work"] <= v["cap"]):
                raise ValueError("invalid forecast " + key)
            choices.extend([("alert", v["cap"], v), ("forest", v["cap"], v)])
        for method, cap, chosen in choices:
            p = int(chosen["alert"]) if method == "alert" else chosen["probability"]
            grouped[case["remaining"], cap, method].append(dict(
                truth=ref["status"], probability=p, work=chosen["work"], model=chosen["modelMs"],
                reply=ref.get("defenses", {}).get(chosen["suggested"])))
    if truth or estimates or not grouped:
        raise ValueError("corpus, evidence and estimates must match")
    reports = []
    for (r, cap, method), rows in sorted(grouped.items()):
        out = dict(sample=args.sample, remaining=r, nodes=cap, method=method, count=len(rows))
        forecast_stats(out, rows, "")
        out["unknown"] = sum(x["truth"] == "unknown" for x in rows)
        if method == "live":
            timing(out, rows, args.budgets)
        else:
            out["mean_budget_charged"] = sum(x["work"] for x in rows) / len(rows)
            summary(out, "charged_nodes", [x["work"] for x in rows])
        losses = [x for x in rows if x["truth"] == "loss"]
        out["suggested_verified"] = sum(x["reply"] == 0 for x in losses)
        out["suggested_defeated"] = sum(bool(x["reply"]) for x in losses)
        out["suggested_unknown"] = sum(x["reply"] is None for x in losses)
        reports.append(out)
    with args.output.open("x", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(reports[0]))
        writer.writeheader()
        for report in reports:
            writer.writerow({k: round(v, 8) if isinstance(v, float) else v for k, v in report.items()})


def live_case(args, case, send, engine):
    """Measure one real search. A checkpoint is usable only when it is observed."""
    start = perf_counter_ns()
    turns = case["remaining"]
    n = case.get("defenses", len(case.get("legal", [])))
    index, probes = 0, 0
    decision = None

    def update(trace, final=False):
        nonlocal index, decision, probes
        recent = trace[-1] if trace else None
        if recent and alert(recent, turns):
            decision = (1., True, recent[7][:4], recent[0])
            return True
        while index < len(args.models):
            cap, forest = args.models[index]
            if not final and (not recent or recent[0] < cap):
                return False
            vector, _, d = signals(turns, n, trace, cap)
            p = predict(forest, vector)
            index += 1
            probes += 1
            if index == len(args.models) or p < args.threshold or p > 1 - args.threshold:
                decision = (p, False, d, cap)
                return True
        return False

    row = measure(args, case, send, engine, update)
    if decision is None:
        update(row["trace"], True)
    p, hit, move, budget = decision
    elapsed = (perf_counter_ns() - start) / 1e6
    return dict(id=case["id"], hash=row["hash"], remaining=turns, ms=elapsed,
                probability=p, alert=hit, suggested=move, checkpoint=budget, probes=probes,
                lastCompletedNodes=row["trace"][-1][0] if row["trace"] else 0,
                ceiling=args.nodes, threshold=args.threshold)


def live(args):
    spec = json.loads(args.model.read_text(encoding="utf-8"))
    if not 0 <= args.threshold < .5 or not args.network.is_file():
        raise ValueError("wrong model, stopping rule or network")
    training = set(spec["trainingGames"])
    cases = unique(read_cases(args.corpus))
    for c in cases.values():
        if (not 0 < c["remaining"] <= 48 or game_key(c) in training
                or c.get("defenses", len(c.get("legal", []))) < 1 or not c["moves"]
                or any(not MOVE.fullmatch(m) for m in c["moves"])):
            raise ValueError("invalid evaluation frame at " + c["id"])
    args.models = [(k, m) for k, m in model_series(spec) if k <= args.nodes]
    if not args.models or args.models[-1][0] != args.nodes:
        raise ValueError("no forest for requested final checkpoint")
    args.puzzle, args.resume, args.jobs = True, False, 1
    run(args, cases, live_case)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(required=True)
    for fn in (train, apply, assess, live):
        p = sub.add_parser(fn.__name__)
        p.set_defaults(run=fn)
        p.add_argument("--output", type=Path, required=True)
        if fn == train:
            p.add_argument("--input", nargs=4, action="append", required=True,
                           metavar=("CASES", "OBSERVATIONS", "EVIDENCE", "DOMAIN"))
            p.add_argument("--nodes", nargs="+", type=int, default=[1024, 2048, 4096, 8192, 16384])
            p.add_argument("--future", type=int, default=32768)
            p.add_argument("--weak", action="store_true")
            p.add_argument("--shared", action="store_true", help="Fit one model across all checkpoints")
            p.add_argument("--constructed", type=float, default=.1)
        else:
            p.add_argument("--corpus", type=Path, required=True)
            if fn == apply:
                p.add_argument("--observations", type=Path, required=True)
                p.add_argument("--model", type=Path, required=True)
            elif fn == live:
                p.add_argument("--model", type=Path, required=True)
                p.add_argument("--engine", type=Path, required=True)
                p.add_argument("--network", type=Path, default=Path(".runtime/pikafish/pikafish.nnue"))
                p.add_argument("--threshold", type=float, default=.01)
                p.add_argument("--nodes", type=int, default=16384)
            else:
                p.add_argument("--evidence", type=Path, required=True)
                p.add_argument("--predictions", type=Path, required=True)
                p.add_argument("--sample", required=True)
                p.add_argument("--threshold", type=float, default=.01)
                p.add_argument("--live", action="store_true", help="Score measured searches in place of replay")
                p.add_argument("--budgets", type=float, nargs="+", default=[],
                               help="Optional native search budgets in milliseconds for measured searches")
    args = parser.parse_args()
    args.run(args)


if __name__ == "__main__":
    main()
