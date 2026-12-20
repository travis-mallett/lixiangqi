#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Score independent bounded-mate evidence. Keep estimates and decisions separate."""

import argparse
from collections import defaultdict
import csv
import math
from pathlib import Path
from statistics import NormalDist

from auc_bounds import auc_bounds
from evidence import identity, read_cases, site, unique

DEADLINE_MS = 1000


def wilson(numerator, trials, confidence=0.95):
    if not 0 <= numerator <= trials:
        raise ValueError("outcome count outside denominator")
    if not trials:
        return None, None, None
    z = NormalDist().inv_cdf(0.5 + confidence / 2)
    p = numerator / trials
    denom = 1 + z ** 2 / trials
    center = (p + z ** 2 / (2 * trials)) / denom
    half = z * math.sqrt((p * (1 - p) + z ** 2 / (4 * trials)) / trials) / denom
    return p, max(0.0, center - half), min(1.0, center + half)


def summary(target, name, xs):
    ordered = sorted(xs)
    if any(not math.isfinite(x) or x < 0 for x in ordered):
        raise ValueError("invalid duration")
    for q in (50, 90, 95, 99, 100):
        number = ordered[math.ceil(len(ordered) * q / 100) - 1] if ordered else None
        target[f"{name}_p{q}"] = number


def rate(target, name, count, total):
    target[name] = count
    target[name + "_n"] = total
    p, lo, hi = wilson(count, total)
    target[name + "_share"] = p
    target[name + "_lo95"] = lo
    target[name + "_hi95"] = hi


def identification(target, name, events, total, possible_events, possible_others):
    """Sharp finite-frame bounds conditional on a non-empty true class.

    The true class can contain any subset of the unlabelled rows. To
    minimize its rate, include only the possible non-events. To maximize,
    include only the possible events. These are not sampling intervals.
    """
    if not 0 <= events <= total or min(possible_events, possible_others) < 0:
        raise ValueError("inconsistent partial labels")
    low = total + possible_others
    high = total + possible_events
    target[name + "_min"] = events / low if low else (1. if high else None)
    target[name + "_max"] = (events + possible_events) / high if high else (0. if low else None)


def check_row(case, evidence, row, kind, error):
    key = case["id"]
    r = case["remaining"]
    if (evidence["hash"] != identity(case) or r != evidence["remaining"]
            or evidence["status"] not in ("loss", "win", "unknown")):
        raise ValueError("unmatched reference at " + key)
    obs = dict(truth=evidence["status"], case=case, error=error, ready=None, witness=None,
               checked=False, result="error", probability=None, suggested=None, cert="unknown", raw=row)
    if row["id"] != key or (kind == "application" and "hash" not in row) or (
            row.get("hash", evidence["hash"]) != evidence["hash"]):
        raise ValueError("unmatched observation at " + key)
    if error:
        return obs
    if kind == "application" and row.get("unscored") is True:
        if (row["mode"] != kind or row["run"] != 1 or row["budget"] != 2000
                or row["group"] != case["group"] or not row.get("error") or row.get("noMate") is not None):
            raise ValueError("invalid first-attempt error at " + key)
        obs["error"] = True
        return obs
    obs["ready"] = row["ms"]
    if not (math.isfinite(obs["ready"]) and obs["ready"] >= 0):
        raise ValueError("invalid timing at " + key)
    if kind == "sensitivity":
        if (row["mode"] != kind or row["group"] != case["group"] or row["hash"] != evidence["hash"]
                or row["threads"] != 1 or not 0 < row["speed"] <= 1000):
            raise ValueError("unexpected simulation at " + key)
        expected = row["inputMs"] + row["wallMs"] * 1000 / row["speed"]
        if (not math.isclose(expected + row["replayMs"], row["ms"])
                or not math.isclose(expected, row["bestmoveMs"])
                or row["movetime"] != 4000 - row["inputMs"] - min(400, 2 * row["inputMs"])):
            raise ValueError("inconsistent simulated time at " + key)
        if row.get("unscored"):
            obs["error"] = True
            return obs
        mate = -row.get("mate", 0)
        signal = 0 < mate <= r and len(row["pv"]) == 2 * mate
        if (not row["pv"] or row["best"] != row["pv"][0] or row["signal"] is not signal
                or min(row["wallMs"], row["inputMs"], row["replayMs"]) < 0):
            raise ValueError("mismatched simulation reply at " + key)
        obs["suggested"] = row["best"]
        if "noMate" in row:
            if row["noMate"] != r or not row["proof"] or len(row["pv"]) != 1 or row["signal"]:
                raise ValueError("invalid simulated escape at " + key)
            obs["cert"] = "loss"
    elif kind == "application":
        # Use the actual validated decision time, before pacing. A callback
        # at one second cannot turn an earlier timeout into a proof.
        expected = max(1, row["cpus"] - 1 if r > 3 else row["cpus"] // 2)
        if (row["mode"] != kind or row["run"] != 1 or row["budget"] != 2000
                or row["threads"] != expected or row["group"] != case["group"]):
            raise ValueError("unexpected application configuration at " + key)
        result = row["decision"]["result"]
        if result not in ("fail", "continue", "win") or row["ok"] != (result != "fail"):
            raise ValueError("unexpected application result at " + key)
        obs["result"] = result
        obs["suggested"] = row.get("best")
        if row.get("noMate") is not None:
            if (row["noMate"] != r or not row["proof"] or result != "fail" or row["exhausted"]
                    or row["pv"] != [row["best"]]):
                raise ValueError("invalid escape claim at " + key)
            obs["cert"] = "loss"
        elif result == "fail" and not row["exhausted"]:
            raise ValueError("unclassified failure at " + key)
        timeline = [row.get(k) for k in ("inputMs", "dispatchMs", "bestmoveMs", "ms")]
        if "replyMs" in row:
            timeline.append(row["replyMs"])
        if (type(row.get("replays")) is not int or row["replays"] != 1
                or any(type(t) not in (int, float) or not 0 <= t < math.inf for t in timeline)
                or timeline != sorted(timeline)):
            raise ValueError("inconsistent application timeline or referee count at " + key)
    else:
        if identity(row) != evidence["hash"] or row["status"] not in ("win", "loss", "unknown"):
            raise ValueError("mismatched worker row at " + key)
        obs["cert"] = row["status"]
        length = len(row["pv"])
        if not ((row["status"] == "unknown" and length == 0)
                or (row["status"] == "loss" and length == 1)
                or (row["status"] == "win" and 0 < length <= 2 * r and length % 2 == 0)):
            raise ValueError("inconsistent worker line at " + key)
        obs["suggested"] = row["pv"][0] if length else row.get("suggestion")
        if kind == "forecast":
            q = row["pWin"]
            if not (0 <= q <= 1) or (row["status"] == "win" and q != 1) or (row["status"] == "loss" and q != 0):
                raise ValueError("invalid probability at " + key)
            obs["probability"] = q
    suggestion = obs["suggested"]
    if suggestion and "legal" in case and site([suggestion]) not in case["legal"]:
        raise ValueError("illegal proposed reply at " + key)
    if obs["cert"] != "unknown" and evidence["status"] not in ("unknown", obs["cert"]):
        raise ValueError("incompatible claimed proof at " + key)
    obs["suggestion_truth"] = evidence["defenses"].get(suggestion)
    if obs["cert"] == "loss":
        obs["witness"] = suggestion
        if not suggestion or obs["suggestion_truth"]:
            raise ValueError("disproved defense at " + key)
        obs["checked"] = obs["suggestion_truth"] == 0
        if obs["checked"] and obs["truth"] != "loss":
            raise ValueError("defense has no corresponding loss label at " + key)
    return obs


def forecast_stats(target, items, prefix):
    n = len(items)
    known = [o for o in items if o["truth"] != "unknown"]
    wins = [o for o in items if o["truth"] == "win"]
    losses = [o for o in items if o["truth"] == "loss"]
    missing = [o for o in items if o["truth"] == "unknown"]
    fp = sum(o["probability"] >= 0.5 for o in losses)
    fn = sum(o["probability"] < 0.5 for o in wins)
    neg = sum(o["probability"] < 0.5 for o in missing)
    rate(target, prefix + "missed_wins", fn, len(wins))
    rate(target, prefix + "missed_losses", fp, len(losses))
    correct = len(known) - fp - fn
    rate(target, prefix + "correct", correct, len(known))
    target[prefix + "unknown_negative"] = neg
    target[prefix + "unknown_positive"] = len(missing) - neg
    # Partial identification intervals contain *all* assignments of missing
    # outcomes, without assuming they resemble the easy-to-verify examples.
    target[prefix + "accuracy_min"] = correct / n if n else None
    target[prefix + "accuracy_max"] = (correct + len(missing)) / n if n else None
    total = len(losses) - fp + fn + neg
    target[prefix + "negative_precision_min"] = (len(losses) - fp) / total if total else None
    target[prefix + "negative_precision_max"] = (len(losses) - fp + neg) / total if total else None
    risk = sum((o["probability"] - int(o["truth"] == "win")) ** 2 for o in known)
    target[prefix + "brier"] = risk / len(known) if known else None
    low = risk + sum(min(o["probability"], 1 - o["probability"]) ** 2 for o in missing)
    high = risk + sum(max(o["probability"], 1 - o["probability"]) ** 2 for o in missing)
    target[prefix + "brier_min"] = low / n if n else None
    target[prefix + "brier_max"] = high / n if n else None
    labels = {"win": 1, "loss": 0, "unknown": None}

    def ranks(part):
        return auc_bounds([labels[o["truth"]] for o in part], [o["probability"] for o in part])

    observed = ranks(known)
    target[prefix + "auc"] = observed[0] if observed else None
    target[prefix + "auc_min"], target[prefix + "auc_max"] = ranks(items) or (None, None)
    for key, subset in [("win", wins), ("loss", losses), ("unknown", missing)]:
        target[prefix + key + "_below_1pct"] = sum(o["probability"] < .01 for o in subset)
        target[prefix + key + "_above_99pct"] = sum(o["probability"] > .99 for o in subset)


def report(group, items, kind):
    results = dict(zip(("sample", "tier", "kind", "remaining", "workers"), group))
    results["total"] = len(items)
    # Wilson intervals here are pointwise. Repeated games (including constructed
    # pairs) need a separate paired analysis and are deliberately rejected.
    if len({o["case"]["game"] for o in items}) != len(items):
        raise ValueError(f"{group} has multiple rows for one game")
    usable = [o for o in items if not o["error"]]
    results["unscored"] = len(items) - len(usable)
    results["unverified_claims"] = sum(o["cert"] == "loss" and not o["checked"] for o in items)
    losses = [o for o in items if o["truth"] == "loss"]
    wins = [o for o in items if o["truth"] == "win"]
    unknown = [o for o in items if o["truth"] == "unknown"]
    results["known_loss"] = len(losses)
    results["known_win"] = len(wins)
    results["unresolved"] = len(unknown)
    checked = [o for o in losses if o["checked"]]
    timely = sum(o["ready"] <= DEADLINE_MS for o in checked)
    rate(results, "timely", timely, len(losses))
    # At this evidence freeze no unlabelled case has an independently
    # checked defense. A subsequent replay warrants a new report.
    identification(results, "timely_verified", timely, len(losses), 0, len(unknown))
    results["late"] = len(checked) - timely
    results["unproved_loss"] = len(losses) - len(checked)
    results["loss_unscored"] = sum(o["error"] for o in losses)
    results["win_unscored"] = sum(o["error"] for o in wins)
    results["unknown_unscored"] = sum(o["error"] for o in unknown)
    # For a first reply alone the reference can establish success, failure, or
    # neither. The proposal can be right even when playback lacked a proof.
    results["loss_suggested_good"] = sum(o.get("suggestion_truth") == 0 for o in losses)
    results["loss_suggested_bad"] = sum((o.get("suggestion_truth") or 0) > 0 for o in losses)
    results["loss_suggested_unknown"] = (len(losses) - results["loss_suggested_good"]
                                          - results["loss_suggested_bad"])
    summary(results, "ready_ms", [o["ready"] for o in usable])
    summary(results, "proved_loss_ms", [o["ready"] for o in checked])
    for name, subset in (("loss", losses), ("win", wins), ("unknown", unknown)):
        summary(results, name + "_ms", [o["ready"] for o in subset if not o["error"]])
    if kind == "sensitivity":
        # A signal in the search protocol isn't the referee's final grade.
        rate(results, "missed_win_signal",
             sum(not o["raw"].get("signal", False) for o in wins if not o["error"]),
             len(wins) - results["win_unscored"])
        rate(results, "spurious_win_signal",
             sum(o["raw"].get("signal", False) for o in losses if not o["error"]),
             len(losses) - results["loss_unscored"])
        for field in ("wallMs", "bestmoveMs", "time"):
            summary(results, field, [o["raw"][field] for o in usable])
    if kind == "application":
        rate(results, "false_rejection", sum(o["result"] == "fail" for o in wins), len(wins))
        rate(results, "false_acceptance", sum(o["result"] in ("continue", "win") for o in losses), len(losses))
        results["unknown_failure"] = sum(o["result"] == "fail" for o in unknown)
        results["unknown_accepted"] = sum(o["result"] in ("continue", "win") for o in unknown)
        for name, total, possible in (("false_rejection", len(wins), results["unknown_failure"]),
                                      ("false_acceptance", len(losses), results["unknown_accepted"])):
            identification(results, name, results[name], total, possible, len(unknown) - possible)
        results["exhausted"] = sum(o["raw"]["exhausted"] for o in usable)
        results["exhausted_loss"] = sum(o["raw"]["exhausted"] for o in losses if not o["error"])
        results["exhausted_win"] = sum(o["raw"]["exhausted"] for o in wins if not o["error"])
        for field in ("inputMs", "dispatchMs", "bestmoveMs", "replyMs"):
            summary(results, field, [o["raw"][field] for o in usable if field in o["raw"]])
        summary(results, "loss_reply_ms", [o["raw"]["replyMs"] for o in losses
                                            if not o["error"] and "replyMs" in o["raw"]])
    if kind == "forecast":
        open_cases = [o for o in usable if o["cert"] == "unknown"]
        results["forecast_only"] = len(open_cases)
        results["closed_win"] = sum(o["cert"] == "win" for o in usable)
        results["closed_loss"] = sum(o["cert"] == "loss" for o in usable)
        forecast_stats(results, usable, "hybrid_")
        forecast_stats(results, open_cases, "forecast_")
        summary(results, "forecast_ms", [o["ready"] for o in open_cases])
        for field in ("clearMs", "elapsedMs", "parseMs", "tacticsMs", "searchMs", "modelMs"):
            summary(results, field, [o["raw"][field] for o in usable])
    return results


def rows(cases, labels, runs, errors, kind, sample, tier):
    if labels.keys() != cases.keys() or runs.keys() | errors.keys() != cases.keys():
        raise ValueError("cases, references and observations must cover exactly the same inputs")
    groups = defaultdict(list)
    for key, c in cases.items():
        if key in errors and (errors[key].get("unscored") is not True
                              or errors[key].get("hash") != identity(c)):
            raise ValueError("only matched unscored first-attempt errors may supersede retries")
        row = runs.get(key) or errors[key]
        # A successful retry can supply device metadata, never an earlier outcome.
        if kind == "application":
            cpus = row.get("cpus")
            if not cpus:
                raise ValueError("missing device at " + key)
            workers = max(1, cpus - 1 if c["remaining"] > 3 else cpus // 2)
            name = f"{tier}/{row['channel']}/{row['browserVersion']}/{cpus}"
        elif kind == "sensitivity":
            name = f"{tier}/permille={row['speed']}/input={row['inputMs']}/replay={row['replayMs']}"
            workers = 1
        else:
            name, workers = tier, 1
        group = (sample, name, kind, c["remaining"], workers)
        groups[group].append(check_row(c, labels[key], row, kind, key in errors))
    if not groups:
        raise ValueError("empty report")
    for group in sorted(groups):
        yield report(group, groups[group], kind)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for field in ("corpus", "evidence", "observations", "output"):
        parser.add_argument("--" + field, required=True, type=Path)
    parser.add_argument("--first-errors", type=Path)
    parser.add_argument("--sample", required=True)
    parser.add_argument("--tier", required=True)
    parser.add_argument("--kind", required=True, choices=("application", "forecast", "probe", "sensitivity"))
    args = parser.parse_args()
    inputs = (unique(read_cases(path)) for path in (args.corpus, args.evidence, args.observations))
    errors = unique(read_cases(args.first_errors)) if args.first_errors else {}
    data = list(rows(*inputs, errors, args.kind, args.sample, args.tier))
    with args.output.open("x", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(data[0]))
        writer.writeheader()
        for r in data:
            writer.writerow({k: round(v, 7) if isinstance(v, float) else v for k, v in r.items()})
    print(f"{len(data)} separate allowance and tier cells. "
          f"{sum(r['unverified_claims'] for r in data)} escape claims still need independent replay.")


if __name__ == "__main__":
    main()
