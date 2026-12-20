# SPDX-License-Identifier: GPL-3.0-or-later
"""Run with python -m unittest discover -s <directory> -p test_auc_bounds.py."""

from itertools import product
from random import Random
from unittest import TestCase, main

from auc_bounds import auc_bounds


def _brute(labels, scores, reference):
    values = []
    for completion in product((0, 1), repeat=labels.count(None)):
        missing = iter(completion)
        filled = [next(missing) if y is None else y for y in labels]
        positives = [i for i, y in enumerate(filled) if y]
        negatives = [i for i, y in enumerate(filled) if not y]
        if not positives or not negatives:
            continue

        def auc(series):
            credit = sum(
                (series[i] > series[j]) + 0.5 * (series[i] == series[j])
                for i in positives
                for j in negatives
            )
            return credit / (len(positives) * len(negatives))

        values.append(auc(scores) - (auc(reference) if reference is not None else 0))
    return (min(values), max(values)) if values else None


class AucBoundsTest(TestCase):
    def test_degenerate(self):
        for labels in ([], [None], [0], [1, 1], [0, 0, 0]):
            scores = list(range(len(labels)))
            self.assertIsNone(auc_bounds(labels, scores))
            self.assertIsNone(auc_bounds(labels, scores, scores))

    def test_shared_labels_and_ties(self):
        self.assertEqual(auc_bounds([None, None], [-2, 4]), (0, 1))
        self.assertEqual(auc_bounds([None, None], [4, 4]), (0.5, 0.5))
        self.assertEqual(auc_bounds([None, None], [0, 1], [0, 1]), (0, 0))
        self.assertEqual(auc_bounds([None, None], [0, 1], [1, 0]), (-1, 1))
        self.assertEqual(auc_bounds([0, 1], [-1, 1], [0, 0]), (0.5, 0.5))
        self.assertEqual(auc_bounds([0, 1], [4, 4], [-1, 1]), (-0.5, -0.5))
        self.assertEqual(auc_bounds([0, None], [4, 4]), (0.5, 0.5))

    def test_bad_data(self):
        for labels, scores, ref in (
            ([0, -1], [1, 2], None),
            ([1, 2], [1, 2], None),
            ([0, 1], [1], None),
            ([0, 1], [0, 1], [1]),
            ([0, 1], [0, float("nan")], None),
            ([0, 1], [0, 1], [1, float("inf")]),
        ):
            with self.assertRaises(ValueError):
                auc_bounds(labels, scores, ref)

    def test_all_completions(self):
        rng = Random(91017)
        for _ in range(250):
            n = rng.randrange(2, 10)
            labels = [rng.choice((0, 1, None, None)) for _ in range(n)]
            candidate = [rng.randrange(6) for _ in labels]
            other = [rng.randrange(6) for _ in labels]
            for reference in (None, other):
                exact = _brute(labels, candidate, reference)
                computed = auc_bounds(labels, candidate, reference)
                if exact is None:
                    self.assertIsNone(computed)
                else:
                    for got, want in zip(computed, exact, strict=True):
                        self.assertAlmostEqual(got, want)


if __name__ == "__main__":
    main()
