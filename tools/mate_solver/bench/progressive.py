#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Forecast after each completed depth, observing when estimates become usable.

A caller can read the most recent estimate while the engine continues its
search. Time to a forecast, time to release the worker, and proof of a
defense are different quantities. This tool cannot issue a puzzle verdict.
"""

import argparse
from collections import defaultdict
import csv
import json
import math
from pathlib import Path
from time import perf_counter_ns

from deadline import forecast_stats, rate, summary
from evidence import unique
from forecast import MOVE, identity, measure, read_cases, run
from frontier import ceilings
from horizon import FIELDS, alert, game_key, grow, join, predict, signals


def train(args):
    labels = unique(read_cases(args.evidence))
    games, x, y, weights = set(), [], [], []
    for case, row in join(args.corpus, args.observations):
        ref = labels.pop(case["id"])
        r, game = case["remaining"], game_key(case)
        if (ref["hash"] != row["hash"] or ref["remaining"] != r or row["nodes"] < args.nodes
                or ref["status"] not in ("win", "loss", "unknown")):
            raise ValueError("incompatible evidence for " + case["id"])
        if int(game[:8], 16) % 10 >= 6:
            continue
        games.add(game)
        if ref["status"] == "unknown":
            continue
        # Each completed depth is a decision opportunity. Use the same
        # weight per opportunity as in the five-checkpoint shared fit.
        for i, step in enumerate(row["trace"]):
            if step[0] > args.nodes or alert(step, r):
                break
            vector, _, _ = signals(r, case["defenses"], row["trace"][:i + 1], step[0])
            x.append(vector)
            y.append(int(ref["status"] == "win"))
            weights.append(.2)
    if labels:
        raise ValueError("extra training evidence")
    result = dict(fields=FIELDS, model=grow(x, y, weights), trainingGames=sorted(games), depth=args.nodes)
    with args.output.open("x", encoding="utf-8") as f:
        json.dump(result, f, separators=(",", ":"))


def stream(args, case, send, engine):
    start = perf_counter_ns()
    forecasts = []
    r = case["remaining"]
    count = case.get("defenses", len(case.get("legal", [])))

    def update(trace):
        step = trace[-1]
        n = step[0]
        vector, first, move = signals(r, count, trace, n)
        p = 1. if first else predict(args.forest, vector)
        elapsed = (perf_counter_ns() - start) / 1e6
        forecasts.append([n, step[1], elapsed, p, first is not None, move])
        return first is not None

    row = measure(args, case, send, engine, update)
    elapsed = (perf_counter_ns() - start) / 1e6
    return dict(id=case["id"], hash=row["hash"], remaining=r, ceiling=args.nodes,
                elapsed=elapsed, forecasts=forecasts)


def collect(args):
    spec = json.loads(args.model.read_text(encoding="utf-8"))
    if spec["fields"] != FIELDS or args.nodes > spec["depth"] or not args.network.is_file():
        raise ValueError("unexpected model, ceiling or network")
    fit = set(spec["trainingGames"])
    cases = unique(read_cases(args.corpus))
    if not cases:
        raise ValueError("empty frame")
    for case in cases.values():
        if (game_key(case) in fit or not 0 < case["remaining"] <= 48 or not case["moves"]
                or case.get("defenses", len(case.get("legal", []))) < 1
                or any(not MOVE.fullmatch(m) for m in case["moves"])):
            raise ValueError("invalid evaluation case " + case["id"])
    args.forest = spec["model"]
    args.puzzle, args.resume, args.jobs = True, False, 1
    run(args, cases, stream)


def validate(case, ref, row, nodes):
    if (ref["status"] not in ("win", "loss", "unknown") or row["ceiling"] != nodes
            or not (identity(case) == ref["hash"] == row["hash"])
            or not (case["remaining"] == ref["remaining"] == row["remaining"])
            or not 0 <= row["elapsed"] < math.inf):
        raise ValueError("unmatched frame at " + case["id"])
    last_n, last_depth, last_time, hit = 0, 0, 0., False
    for n, depth, t, p, direct, move in row["forecasts"]:
        if (hit or not last_n <= n <= nodes or not 0 < n or not last_depth < depth
                or not last_time <= t <= row["elapsed"] or not 0 <= p <= 1
                or type(direct) is not bool or (direct and p != 1) or not MOVE.fullmatch(move)):
            raise ValueError("invalid sequence at " + case["id"])
        last_n, last_depth, last_time, hit = n, depth, t, direct


def point(rows, budget, field):
    observations = []
    selected = []
    scores = []
    labels = {"win": 1, "loss": 0, "unknown": None}
    for ref, log in rows:
        choice = next((x for x in reversed(log["forecasts"]) if x[field] <= budget), None)
        scores.append((labels[ref["status"]], choice[3] if choice else None))
        if choice:
            n, depth, t, p, direct, move = choice
            observations.append(dict(truth=ref["status"], probability=p, direct=direct,
                                     reply=ref.get("defenses", {}).get(move)))
            selected.append(t)
    out = dict(clock="elapsed_ms" if field == 2 else "nodes", budget=budget, cases=len(rows),
               available=len(observations))
    for status in ("loss", "win", "unknown"):
        part = [x for x in observations if x["truth"] == status]
        total = sum(r["status"] == status for r, _ in rows)
        out[status + "_not_ready"] = total - len(part)
        out[status + "_direct"] = sum(x["direct"] for x in part)
        if status != "unknown":
            # Include missing responses. A deadline providing no estimate
            # cannot earn credit even when a later call would be correct.
            correct = sum((x["probability"] >= .5) == (status == "win") for x in part)
            rate(out, status + "_correct_by_budget", correct, total)
    out["reply_checked_on_losses"] = sum(x["reply"] == 0 and x["truth"] == "loss" for x in observations)
    forecast_stats(out, observations, "available_")
    out.update(ceilings(scores))
    summary(out, "last_update_ms", selected)
    return out


def assess(args):
    labels = unique(read_cases(args.evidence))
    logs = unique(read_cases(args.observations))
    grouped = defaultdict(list)
    seen = set()
    for case in read_cases(args.corpus):
        r, game, k = case["remaining"], case["game"], case["id"]
        if (r, game) in seen or not game:
            raise ValueError("need one source per allowance")
        seen.add((r, game))
        ref, row = labels.pop(k), logs.pop(k)
        validate(case, ref, row, args.nodes)
        grouped[r].append((ref, row))
    if labels or logs or not grouped:
        raise ValueError("incomplete frame")
    if any(b <= 0 or not math.isfinite(b) for b in args.ms):
        raise ValueError("invalid time budget")
    data = []
    for r, rows in sorted(grouped.items()):
        base = dict(sample=args.sample, remaining=r, ceiling=args.nodes)
        summary(base, "worker_release_ms", [log["elapsed"] for _, log in rows])
        summary(base, "first_update_ms", [log["forecasts"][0][2] for _, log in rows if log["forecasts"]])
        for ms in args.ms:
            data.append({**base, **point(rows, ms, 2)})
        for n in sorted({1 << i for i in range(6, args.nodes.bit_length())} | {args.nodes}):
            data.append({**base, **point(rows, n, 0)})
    with args.output.open("x", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(data[0]))
        writer.writeheader()
        for row in data:
            writer.writerow({k: round(v, 8) if isinstance(v, float) else v for k, v in row.items()})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    cmd = parser.add_subparsers(required=True)
    for fn in (train, collect, assess):
        p = cmd.add_parser(fn.__name__)
        p.set_defaults(fn=fn)
        p.add_argument("--nodes", type=int, default=16384)
        p.add_argument("--corpus", type=Path, required=True)
        p.add_argument("--output", type=Path, required=True)
        if fn == collect:
            p.add_argument("--engine", type=Path, required=True)
            p.add_argument("--network", type=Path, default=Path(".runtime/pikafish/pikafish.nnue"))
            p.add_argument("--model", type=Path, required=True)
        else:
            p.add_argument("--observations", type=Path, required=True)
            p.add_argument("--evidence", type=Path, required=True)
        if fn == assess:
            p.add_argument("--sample", required=True)
            p.add_argument("--ms", nargs="+", type=float, default=[1, 3, 6.65, 15, 42, 75, 130.4, 250, 1000])
    args = parser.parse_args()
    if not 0 < args.nodes <= 1_000_000_000:
        parser.error("invalid search ceiling")
    args.fn(args)


if __name__ == "__main__":
    main()
