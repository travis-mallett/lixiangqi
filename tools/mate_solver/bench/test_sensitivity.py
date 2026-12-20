# SPDX-License-Identifier: GPL-3.0-or-later
"""Run with python -B test_sensitivity.py. No source games or model files needed."""
from fractions import Fraction
from itertools import product
import json
from pathlib import Path
import random
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest

import sensitivity as trial


def oracle(rows, target, alpha):
    scores = {}
    for g, y, p, _ in rows:
        if y == target:
            scores[g] = max(scores.get(g, -2), -p if target else p)
    vals = sorted(scores.values()) + [0 if target else 1]
    k = len(vals) - int(len(vals) * alpha)
    return vals[k - 1]


def completions(rows, choices):
    indices = [i for i, row in enumerate(rows) if row[1] < 0]
    for labels in product(choices, repeat=len(indices)):
        changed = list(rows)
        for i, y in zip(indices, labels):
            g, _, p, b = rows[i]
            changed[i] = g, y, p, b
        yield changed


def acceptable(rows, target, alpha):
    known = {g for g, y, _, _ in rows if y == target}
    bad = {g for g, y, p, _ in rows if y == target and (p >= .5) != target}
    return Fraction(1 + len(bad), 1 + len(known)) <= alpha


class TestSensitivity(unittest.TestCase):
    def test_oracle_and_cost(self):
        rng = random.Random(87315219)
        for _ in range(90):
            scores = [0., .1, .25, .5, .99, 1.]
            rows = [(rng.randrange(5), rng.choice([-1, -1, 0, 1]), rng.choice(scores), rng.choice(scores))
                    for _ in range(rng.randint(1, 7))]
            for target in (0, 1):
                a = rng.choice([Fraction(1, 100), Fraction(1, 4), Fraction(1, 3), Fraction(2, 5), Fraction(4, 7)])
                q = max(oracle(w, target, a) for w in completions(rows, (0, 1)))
                cost = None
                for v in completions(rows, (-1, 0, 1)):
                    paid = sum(x[1] < 0 and y[1] >= 0 for x, y in zip(rows, v))
                    if cost is None or paid < cost:
                        if all(acceptable(w, target, a) for w in completions(v, (0, 1))):
                            cost = paid
                ans = trial.protect(rows, target, a)
                self.assertEqual(ans["boundary"], abs(q))
                self.assertEqual(ans["optimisticRowsAtHalf"], cost)
            all_gains = [sum(int((p >= .5) == y) - int((b >= .5) == y) for _, y, p, b in v)
                         for v in completions(rows, (0, 1))]
            self.assertEqual(trial.summarize(rows, a)["correctGain"], [min(all_gains), max(all_gains)])

    def test_cost_larger(self):
        rng = random.Random(187211)
        for _ in range(300):
            b = rng.randint(2, 119)
            a = rng.randint(1, b - 1)
            required = rng.randint(0, 35 * b)
            m, u, v = ([rng.randint(1, 10) for _ in range(rng.randint(0, 12))] for _ in range(3))
            safe = rng.randint(0, 10)
            raw = {0: 0}
            menus = [[(k, b)] for k in m] + [[(k, b - a)] for k in u]
            menus += [[(k, b - a), (k + 1, b)] for k in v] + [[(1, a)]] * safe
            for choices in menus:
                for cost, gain in list(raw.items()):
                    for extra, reward in choices:
                        raw[cost + extra] = max(raw.get(cost + extra, 0), gain + reward)
            expected = min((k for k, gain in raw.items() if gain >= required), default=None)
            self.assertEqual(trial.minimum(a, b, required, m, u, v, safe), expected)

    def test_bind(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            args = SimpleNamespace(corpus=root / "cases.jsonl", predictions=root / "p.jsonl",
                                   evidence=root / "y.jsonl", reference=None, nodes=512,
                                   sample="toy", alpha=Fraction(1, 100))
            cases, values, labels = [], [], []
            for j in (0, 1, 2):
                c = dict(id=f"private-id-{j}", game="private-game", remaining=4 + j % 2,
                         fen="4k4/9/9/9/9/4P4/9/9/9/4K4 w - - 0 1", moves=["e4e5"])
                k = dict(id=c["id"], hash=trial.identity(c))
                values.append(dict(**k, estimates=[dict(**k, remaining=c["remaining"], cap=512,
                                                       probability=.75, alert=False)]))
                labels.append(dict(**k, remaining=c["remaining"], status=["win", "loss", "unknown"][j]))
                cases.append(c)

            def write(path, rows):
                path.write_text("".join(json.dumps(v) + "\n" for v in rows), encoding="utf-8")

            write(args.corpus, cases)
            write(args.predictions, values)
            write(args.evidence, labels)
            result = trial.run(args)
            self.assertEqual([r["remaining"] for r in result], [4, 5])
            self.assertEqual(result[0]["rows"], 2)
            self.assertNotIn("private", json.dumps(result))
            for change in (dict(hash="wrong"), dict(remaining=3), dict(lower=9), dict(status="guess")):
                write(args.evidence, [dict(labels[0], **change), *labels[1:]])
                with self.assertRaises((ValueError, KeyError)):
                    trial.run(args)
            write(args.evidence, labels)
            write(args.predictions, [*values, values[0]])
            with self.assertRaises(ValueError):
                trial.run(args)
            values[0]["estimates"][0]["probability"] = float("nan")
            write(args.predictions, values)
            with self.assertRaises(ValueError):
                trial.run(args)


if __name__ == "__main__":
    unittest.main()
