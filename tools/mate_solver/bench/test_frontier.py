# SPDX-License-Identifier: GPL-3.0-or-later

from itertools import product
from random import Random
from unittest import TestCase

from frontier import ceilings


class ThresholdStudy(TestCase):
    def test_brute(self):
        rng = Random(290413)
        for _ in range(400):
            y = [0, 1] + rng.choices([None, 0, 1, None], k=6)
            ps = rng.choices([None, 0., .1, .5, .7, .99, 1.], k=len(y))
            limits = ceilings(zip(y, ps))

            def score(t, v):
                return min(sum(z == label and p is not None and int(p >= t) == label for z, p in zip(v, ps))
                           / v.count(label) for label in (0, 1))

            def point(t):
                rates = []
                for guess in product([0, 1], repeat=y.count(None)):
                    replacements = iter(guess)
                    rates.append(score(t, [x if x is not None else next(replacements) for x in y]))
                return score(t, y), min(rates), max(rates)

            points = [point(t) for t in [1.5, .5, *(p for p in ps if p is not None)]]
            expected = (*points[1], *map(max, zip(*points)))
            self.assertEqual(tuple(limits.values()), expected)

    def test_missing_or_invalid(self):
        self.assertTrue(all(x is None for x in ceilings([(1, 1), (None, 0)]).values()))
        self.assertEqual(ceilings([(1, None), (0, 0.)])["oracle_known"], 0.)
        self.assertEqual(ceilings([(0, .5), (1, .5)])["oracle_known"], 0.)
        for sample in [[(2, .4)], [(1, float("nan"))], [(0, 1.1)]]:
            with self.assertRaises(ValueError):
                ceilings(sample)
