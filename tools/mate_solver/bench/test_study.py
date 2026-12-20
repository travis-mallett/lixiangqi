#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Negative controls for the evidence and deadline accounting."""

import argparse
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

import budget
import deadline
import progressive
from evidence import Evidence, site, unique
from forecast import identity, measure
from horizon import FIELDS, alert, measured, model_series, select, signals, timing
from unseen import HISTORY, choose, prefixes, proximity, retained


def case(key="a", remaining=3):
    return dict(id=key, game="g-" + key, fen="2baka1N1/9/4b2c1/6p1p/3R5/2PN2P2/4P3P/4C4/5R3/rpBAKAB2 b - - 2 19",
                moves=["a0a9", "d5d9"], remaining=remaining, legal=["e10e9", "e10d10"], group=f"R{remaining}")


def observation(c, **fields):
    row = dict(id=c["id"], hash=identity(c), mode="application", run=1, budget=2000,
               group=c["group"], cpus=4, threads=2 if c["remaining"] <= 3 else 3,
               ms=1000., replyMs=1010., best="e9d9", pv=["e9d9"], decision={"result": "fail"},
               ok=False, proof=True, exhausted=False, noMate=c["remaining"], inputMs=10., dispatchMs=30.,
               bestmoveMs=980., replays=1, channel="browser", browserVersion="1")
    row.update(fields)
    return row


class Accounting(unittest.TestCase):
    def test_evidence_is_one_sided(self):
        c = case()
        e = Evidence([c])
        e.add("a", "loss", "first", "e9d9")
        with self.assertRaises(ValueError):
            e.add("a", "win", "second", distance=2)
        self.assertEqual(site(["e9d9"]), "e10d10")
        with self.assertRaises(ValueError):
            e.add("a", "loss", "forged", "e0e1")
        with self.assertRaises(ValueError):
            unique([c, c])

    def test_shorter_positive_needs_exact_history(self):
        c = case()
        e = Evidence([c])
        row = ["a", c["fen"], site(c["moves"]), "2", "1", "3", "e0d0"]
        checked = ["a", "1", "3", "1", "1"]
        e.checked_strategy(row, checked)
        self.assertEqual(e.results["a"]["upper"], 1)
        # The fixture tests the binding of a verifier receipt, not move legality.
        with self.assertRaises(ValueError):
            e.checked_strategy(row, checked, strict=True)
        with self.assertRaises(ValueError):
            e.checked_strategy(row[:2] + ["a1a9"] + row[3:], checked, strict=True)
        with self.assertRaises(ValueError):
            e.checked_strategy(row, [*checked[:-1], "0"])

    def test_partial_survival_is_not_a_verdict(self):
        c = case()
        e = Evidence([c])
        with tempfile.TemporaryDirectory() as tmp:
            a, b = Path(tmp) / "frame.json", Path(tmp) / "proof.json"
            a.write_text(json.dumps([c]))
            r = dict(id="a", pv=[], status="unknown", survived=2, witness="e9d9")
            b.write_text(json.dumps([r]))
            e.exhaustive(a, b)
            self.assertEqual(e.results["a"]["lower"], 3)
            self.assertEqual(e.results["a"]["status"], "unknown")
            self.assertFalse(e.results["a"]["defenses"])
            with self.assertRaises(ValueError):
                e.add("a", "win", "invalid", distance=2)
            b.write_text(json.dumps([{**r, "survived": 3}]))
            with self.assertRaises(ValueError):
                e.exhaustive(a, b)
            a.write_text(json.dumps([{**c, "remaining": 2}]))
            with self.assertRaises(ValueError):
                e.exhaustive(a, b)

    def test_replay_must_bind_the_actual_defense(self):
        c = case()
        e = Evidence([c])
        e.add("a", "loss", "independent", "e9e8")
        r = observation(c)
        self.assertFalse(deadline.check_row(c, e.results["a"], r, "application", False)["checked"])
        e.add("a", "loss", "additional", "e9d9")
        self.assertTrue(deadline.check_row(c, e.results["a"], r, "application", False)["checked"])
        for field in [dict(hash=""), dict(proof=False), dict(pv=["e9e8"]), dict(pv=["e9d9", "a1a2"]),
                      dict(replays=0), dict(replays=2), dict(inputMs=-1), dict(dispatchMs=9),
                      dict(ms=350, bestmoveMs=1500), dict(bestmoveMs=float("nan")), dict(dispatchMs=None),
                      dict(noMate=2), dict(exhausted=True), dict(threads=3), dict(ms=-1), dict(ms=1011)]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                deadline.check_row(c, e.results["a"], {**r, **field}, "application", False)
        del r["hash"]
        with self.assertRaisesRegex(ValueError, "unmatched observation"):
            deadline.check_row(c, e.results["a"], r, "application", False)

    def test_failed_search_and_retry_both_stay_in_denominator(self):
        cs = [case(k) for k in "abcdefg"]
        e = Evidence(cs)
        rows = {c["id"]: observation(c) for c in cs}
        for k in "abcde":
            e.add(k, "loss", "checked", "e9d9")
        rows["b"]["ms"] = 1000.001
        rows["c"].pop("noMate")
        rows["c"].update(ms=3950, replyMs=4005, proof=False, exhausted=True)
        rows["d"].pop("noMate")
        rows["d"].update(unscored=True, error="interruption")
        first_errors = {"e": dict(id="e", hash=identity(cs[4]), unscored=True)}
        e.add("f", "win", "replay", distance=3)
        for k in "fg":
            rows[k].pop("noMate")
            rows[k].update(proof=False, exhausted=True, ms=3900, replyMs=4010)
        result, = deadline.rows(unique(cs), e.results, rows, first_errors, "application", "frame", "tier")
        self.assertEqual((result["timely"], result["late"], result["unproved_loss"]), (1, 1, 3))
        self.assertEqual((result["timely_n"], result["unscored"], result["loss_unscored"]), (5, 2, 2))
        self.assertEqual((result["false_rejection"], result["unresolved"]), (1, 1))
        self.assertEqual(result["loss_suggested_good"], 3)
        self.assertEqual(result["timely_share"], .2)
        self.assertEqual(result["timely_verified_min"], 1 / 6)
        self.assertEqual(result["timely_verified_max"], 1 / 5)
        self.assertEqual(result["false_rejection_min"], 1)
        self.assertEqual(result["false_rejection_max"], 1)

    def test_unknown_label_extremes(self):
        # Compare to all possible assignments, including an empty observed
        # class, only unscored rows, or no possible members of the class.
        for events, total in [(0, 0), (0, 1), (1, 1), (1, 3)]:
            for yes in range(4):
                for no in range(4):
                    rates = [(events + i) / (total + i + j) for i in range(yes + 1)
                             for j in range(no + 1) if total + i + j]
                    out = {}
                    deadline.identification(out, "risk", events, total, yes, no)
                    self.assertEqual(out["risk_min"], min(rates, default=None))
                    self.assertEqual(out["risk_max"], max(rates, default=None))

    def test_never_pool(self):
        cs = [case("a", 3), case("b", 4), case("c", 4)]
        e = Evidence(cs)
        rows = {c["id"]: observation(c) for c in cs}
        rows["c"].update(cpus=2, threads=1)
        def groups():
            return list(deadline.rows(unique(cs), e.results, rows, {}, "application", "frame", "tier"))
        self.assertEqual(len(groups()), 3)
        rows["c"] = observation(cs[2])
        cs[2]["game"] = cs[1]["game"]
        with self.assertRaises(ValueError):
            groups()
        self.assertLess(deadline.wilson(380, 380)[1], .99)
        self.assertEqual(deadline.wilson(0, 0), (None, None, None))

    def test_work_clock_and_unobserved_truth(self):
        c = case()
        e = Evidence([c])
        e.add("a", "loss", "checked", "e9d9")
        row = dict(id="a", mode="sensitivity", hash=identity(c), group="R3", ms=1000, wallMs=42, speed=70,
                   inputMs=200, replayMs=200, bestmoveMs=800, movetime=3400, best="e9d9", pv=["e9d9"],
                   threads=1, noMate=3, proof=True, signal=False)
        self.assertTrue(deadline.check_row(c, e.results["a"], row, "sensitivity", False)["checked"])
        for patch in [dict(signal=True), dict(speed=0), dict(wallMs=41.9), dict(movetime=4000)]:
            with self.assertRaises(ValueError):
                deadline.check_row(c, e.results["a"], {**row, **patch}, "sensitivity", False)
        stats = {}
        deadline.forecast_stats(stats, [dict(truth="unknown", probability=.02),
                                        dict(truth="loss", probability=.1)], "")
        self.assertEqual((stats["accuracy_min"], stats["accuracy_max"]), (.5, 1))
        self.assertEqual((stats["negative_precision_min"], stats["negative_precision_max"]), (.5, 1))

    def test_signal_has_no_proof_privilege(self):
        line = "info depth 2 seldepth 4 multipv 1 score nomate 3 proved nodes 45 time 6 pv e9d9"
        self.assertTrue(budget.parse(line)["proof"])
        with self.assertRaises(ValueError):
            budget.parse(line.replace(" proved", ""))
        self.assertFalse(budget.parse(line.replace("nomate 3 proved", "cp 3000"))["proof"])
        self.assertIsNone(budget.parse(line.replace("nomate 3 proved", "cp 3000 upperbound")))

    def test_prediction_uses_only_completed_work(self):
        c = case()
        opts = argparse.Namespace(nodes=1024, puzzle=True)
        trace = [
            "info depth 1 seldepth 1 multipv 1 score cp -300 nodes 10 nps 1 time 1 pv e9d9",
            "info depth 2 seldepth 4 multipv 1 score mate -1 lowerbound nodes 12 nps 1 time 1 pv e9d9 f1f9",
            "info depth 2 seldepth 4 multipv 1 score mate -1 nodes 1025 nps 1 time 2 pv e9d9 f1f9",
            "bestmove e9d9",
        ]
        sent = []
        row = measure(opts, c, sent.append, argparse.Namespace(stdout=iter(trace)))
        self.assertEqual(len(row["trace"]), 1)
        self.assertIn("nodes 1025", sent[1])
        more = [1025, 3, 4, 1, 2, None, -1, "e9d9f1f9"]
        self.assertTrue(alert(more, 3))
        self.assertFalse(alert(more[:-1] + ["e9d9"], 3))
        self.assertEqual(signals(3, 2, row["trace"], 1024), signals(3, 2, [*row["trace"], more], 1024))
        estimates = [{"alert": False, "probability": p} for p in (.35, .002, .9)]
        self.assertEqual(select(estimates, .01), estimates[1])

    def test_model_checkpoints(self):
        spec = dict(fields=FIELDS, model={"trees": []}, future=2048, checkpoints=[256, 1024])
        a, b = model_series(spec)
        self.assertIs(a[1], b[1])
        for cutoffs in ([0], [], [15, 15], [1024, 256], [4096]):
            with self.assertRaises(ValueError):
                model_series({**spec, "checkpoints": cutoffs})

    def test_forecast_deadline_accounts_for_late_correct_calls(self):
        live = dict(id="a", remaining=6, ceiling=4096, threshold=.01, probability=.004,
                    checkpoint=1024, lastCompletedNodes=1523, probes=1, alert=False, ms=42.)
        _, one = measured(live, 6, .01)
        result = {}
        timing(result, [dict(one, truth="loss"), dict(one, truth="loss", elapsed=42.001),
                        dict(one, truth="win"), dict(one, truth="unknown")], [42])
        self.assertEqual(result["loss_42ms_correct_ready_share"], .5)
        self.assertEqual(result["win_42ms_correct_ready_share"], 0)
        self.assertNotIn("unknown_42ms_correct_ready", result)
        for change in (dict(ms=-1), dict(threshold=.02), dict(lastCompletedNodes=4097),
                       dict(alert=True), dict(probes=0)):
            with self.assertRaises(ValueError):
                measured({**live, **change}, 6, .01)

    def test_progressive_lookahead(self):
        c = case()
        ref = dict(status="win", remaining=3, hash=identity(c))
        row = dict(hash=identity(c), remaining=3, ceiling=128, elapsed=40.,
                   forecasts=[[11, 1, 4., .12, False, "e9d9"], [83, 2, 13., 1., True, "e9d9"]])
        progressive.validate(c, ref, row, 128)
        points = [progressive.point([(ref, row)], t, 2) for t in (3, 4, 12, 13)]
        self.assertEqual([x["win_correct_by_budget"] for x in points], [0, 0, 0, 1])
        self.assertEqual(points[0]["win_not_ready"], 1)
        self.assertEqual(points[0]["win_correct_by_budget_n"], 1)
        self.assertEqual(progressive.point([(ref, row)], 82, 0)["win_correct_by_budget"], 0)
        with self.assertRaises(ValueError):
            progressive.validate(c, ref, {**row, "elapsed": 11}, 128)
        with self.assertRaises(ValueError):
            progressive.validate(c, ref, {**row, "forecasts": row["forecasts"][::-1]}, 128)

    def test_nearby_deviation_selection(self):
        published = ["b2b9", "c2c9"]
        self.assertEqual(proximity("c2c8", published), (0, 1))
        self.assertEqual(proximity("b2e2", published), (0, 10))
        self.assertEqual(proximity("e9c9", published), (1, 0))
        self.assertEqual(proximity("a1b3", published), (2, 0))

    def test_reachable_prefixes_keep_alternative_attacks_and_first_defenses(self):
        lines = ["abcde", "axcde", "abfgh", "abfih", "jbckl"]
        self.assertEqual(prefixes(lines, 0), {()})
        self.assertEqual(prefixes(lines, 1), {tuple("ab"), tuple("jb")})
        self.assertEqual(prefixes(lines, 2), set(map(tuple, ("abcd", "abfg", "jbck"))))
        self.assertEqual(prefixes(lines, 2, all_branches=True), {tuple(s[:4]) for s in lines})
        self.assertEqual(prefixes(lines[::-1], 2), set(map(tuple, ("abfi", "abcd", "jbck"))))
        with self.assertRaisesRegex(ValueError, "solution ended"):
            prefixes(lines, 3)

    def test_retained_prefix_excludes_both_the_accepted_and_the_previous_move(self):
        with tempfile.TemporaryDirectory() as temp:
            work = Path(temp)
            cfg = argparse.Namespace(db=work / "catalog.db", history=work, exclude=[],
                                     nearby=False, retained=work / "test.json")
            x = case("repeat", 6)
            x.update(puzzle="p", split="test", n=3, published=["d5d8"])
            x["moves"] = ["a0a9", "a5a6", "e9e8", "a6d6", "e8e9", "d5d9"]
            cfg.retained.write_text(json.dumps([x]))
            for name in HISTORY:
                (work / (name + ".jsonl")).write_text(json.dumps(x) + "\n" if name == "six" else "")
            puzzle = dict(fen=x["fen"], gameId=x["game"],
                          playback=dict(objective="mate", solutions=[["a6a7", "e10e9", "a7d7", "e9e10", "d6d9"]]),
                          sourceSnapshot=dict(initialFen=x["fen"], moves=["a1a10"]))
            db = sqlite3.connect(cfg.db)
            try:
                db.execute("CREATE TABLE catalog_live(id TEXT, document TEXT)")
                db.execute("INSERT INTO catalog_live VALUES('p', ?)", (json.dumps(puzzle),))
                db.commit()
            finally:
                db.close()
            row, = retained(cfg)
            self.assertEqual(row["moves"], x["moves"][:-1])
            self.assertEqual(row["published"], ["d6d9"])
            menu = ["repeat-adjacent\td6d10 old b\td6d9 retained b\td6d8 new b\td6f6 far b"]
            picked, = choose(cfg, [row], menu)
            self.assertEqual(picked["available"], 2)
            self.assertEqual(picked["moves"], [*x["moves"][:-1], "d5d7"])
            self.assertEqual(picked["source"]["moves"], picked["moves"])
            x["remaining"] = 5
            cfg.retained.write_text(json.dumps([x]))
            with self.assertRaisesRegex(ValueError, "wrong retained path"):
                list(retained(cfg))


if __name__ == "__main__":
    unittest.main()
