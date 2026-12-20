"""Invariants, sample replays and error paths for the standalone estimator."""

import json
import math
import re
import subprocess
import sys
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path

from . import estimate, estimate_many
from .model import _adjustment, _continuation, _paths, assess
from .replay import inventory, position, replay
from .research.rivals import compare
from .scale import SCALE
from .validate import anchors, fit, folds, predictions, ranks


def transform(row, swap_colors):
    """Mirror the files, optionally reversing ranks and exchanging the sides too."""
    board = [rank[::-1] for rank in row.fen.split()[0].split("/")]
    if swap_colors:
        board = [rank.swapcase() for rank in board[::-1]]

    def square(match):
        file = chr(ord("a") + ord("i") - ord(match[1]))
        rank = 11 - int(match[2]) if swap_colors else int(match[2])
        return file + str(rank)

    return {
        "fen": "/".join(board) + (" b" if swap_colors else " w") + " - - 0 1",
        "solution": re.sub(r"([a-i])(10|[1-9])", square, row.solution),
    }


class ContractTest(unittest.TestCase):
    def test_only_position_and_moves_are_admitted(self):
        data = {
            "id": "x",
            "fen": "  position   w ",
            "solution": "a1a2 a9a10",
            "rating": object(),
            "elo": object(),
            "metadata": object(),
            "player": object(),
            "tags": object(),
            "startingCp": object(),
        }
        self.assertEqual(
            position(data), {"fen": "position w", "solutions": [["a1a2", "a9a10"]]}
        )

    def test_inventory_alignment(self):
        row = {
            "_id": "x",
            "retired": False,
            "fen": "board",
            "line": "a1a2 a9a10",
            "playback": {"solutions": [["a9a10"]], "objective": "anything"},
        }
        exported = list(inventory({"puzzles": [row, {"retired": True}]}))
        self.assertEqual(
            exported,
            [{"id": "x", "fen": "board", "setup": "a1a2", "solutions": [["a9a10"]]}],
        )
        with self.assertRaisesRegex(ValueError, "inconsistent"):
            list(inventory([{**row, "line": "a1a2 b1b2"}]))

    def test_reject_missing_or_ambiguous_lines(self):
        for fields in [
            {},
            {"solution": []},
            {"solution": "a1a2", "solutions": []},
            {"solutions": "a1a2"},
            {"solution": [""]},
            {"solution": "a1a2", "setup": "a1a2 c9c10"},
        ]:
            with self.subTest(fields=fields), self.assertRaises(ValueError):
                position({"fen": "board", **fields})

    def test_scale_and_midrank_ties(self):
        self.assertEqual(SCALE.elo(0), 50)
        self.assertEqual(SCALE.elo(SCALE.midpoint), 1525)
        values = [SCALE.elo(i / 10) for i in range(200)]
        self.assertEqual(values, sorted(values))
        self.assertLessEqual(max(values), 3000)
        self.assertEqual(ranks([4, 1, 4, 9]), [2.5, 1, 2.5, 4])

    def test_holdouts_exclude_all_related_cases(self):
        rows = anchors()
        for i, train in enumerate(folds(rows, True)):
            self.assertNotIn(i, train)
            self.assertTrue(
                all(rows[i].motifs.isdisjoint(rows[j].motifs) for j in train)
            )
        subset = rows[:6]
        lengths = [row.length for row in subset]
        altered = [replace(subset[0], elo=3000), *subset[1:]]
        self.assertEqual(
            predictions(subset, lengths)[0], predictions(altered, lengths)[0]
        )


class NativeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.refs = {r.key: r for r in anchors()}
        rows = {
            key: {"fen": r.fen, "solution": r.solution} for key, r in cls.refs.items()
        }
        r = cls.refs["T51"]
        rows.update(
            {
                "mirrored": transform(r, False),
                "swapped": transform(r, True),
                "both": {
                    "fen": r.fen,
                    "solutions": [r.solution, r.alternate, r.alternate],
                },
                "reordered": {"fen": r.fen, "solutions": [r.alternate, r.solution]},
                "decorated": {
                    **rows["T51"],
                    "rating": -100,
                    "elo": 99999,
                    "themes": ["decoy"],
                    "playback": {"startingCp": 900},
                },
                "declined": {
                    "fen": rows["T34"]["fen"],
                    "solution": cls.refs["T34"].alternate,
                },
                "setup": {
                    "fen": "1r3abC1/nc3k3/9/R7p/9/6P2/P7P/4B4/4A4/1NBAK4 b - - 0 38",
                    "setup": "b9e9",
                    "solution": "a7f7",
                },
                "root": {
                    "fen": "1r3abC1/n3ck3/9/R7p/9/6P2/P7P/4B4/4A4/1NBAK4 w - - 0 1",
                    "solution": "a7f7",
                },
                "stalemate": {
                    "fen": "4ka3/4a4/2N6/9/9/9/P1P6/9/4n4/2BAKAB2 w - - 0 34",
                    "solution": "e1e2",
                },
                "forced": {
                    "fen": "3ak1b2/4a4/4b4/4C3p/5R3/4P4/P6nP/9/4A4/3A1Kr2 w - - 0 29",
                    "solution": "f1f2 g1g2 f2f1 g2g1 f1f2 g1g2 f2f1 h4f3 f6f3 g2g1 f1f2 g1g2 f2f1 g2g1 f1f2 g1f1 e2f1 i7i6 f3f10",
                },
                "quiet": {
                    "fen": "4k4/9/9/9/9/9/9/2N1n4/4A4/2BAK4 w - - 2 44",
                    "solution": "c1e3 e10e9 e1f1 e9e8 c3d5 e8e9 d5e7 e9e8 e7g8 e8d8 g8f10",
                },
                "short": {"fen": rows["T03"]["fen"], "solution": "i7i10 e8g10"},
                "twoMates": {
                    "fen": "3aka1r1/9/b3N2c1/p2N4p/9/9/4P2R1/2c6/9/2BAKAB2 b - - 2 17",
                    "setup": "c3d3",
                    "solution": "e8c9",
                },
            }
        )
        cls.traces = dict(replay(({"id": key, **row} for key, row in rows.items())))
        cls.scores = {key: assess(t) for key, t in cls.traces.items()}

    def test_references_are_legal_finishes_and_reproduce_calibration(self):
        values = [self.scores[key] for key in self.refs]
        self.assertTrue(all(a.terminal for a in values))
        self.assertEqual(
            fit(
                [a.base_difficulty for a in values], [r.elo for r in self.refs.values()]
            ),
            SCALE,
        )

    def test_ignored_fields_and_symmetries(self):
        self.assertEqual(self.scores["decorated"], self.scores["T51"])
        self.assertEqual(self.scores["root"], self.scores["setup"])
        for key in ["mirrored", "swapped"]:
            self.assertEqual(self.scores["T51"].difficulty, self.scores[key].difficulty)

    def test_multiple_accepted_moves_and_order(self):
        both = self.scores["both"]
        self.assertEqual(both.components, self.scores["reordered"].components)
        # After h5h10 the supplied e7e9 and the unlisted d9e9 both finish.
        # This gives three paths but still only two choices at the root.
        self.assertEqual(both.paths, 3)
        self.assertEqual(both.turns[-1].accepted, 2)
        self.assertEqual(both.turns[0].accepted, 2)
        self.assertLess(both.turns[0].surprise, self.scores["T51"].turns[0].surprise)
        self.assertAlmostEqual(
            sum(p for p, _, _ in _paths(self.traces["both"]["root"])), 1
        )
        self.assertEqual(self.scores["twoMates"].turns[0].accepted, 2)

    def test_checkmate_stalemate_and_defender_final_ply(self):
        self.assertTrue(self.scores["stalemate"].terminal)
        self.assertFalse(self.scores["stalemate"].turns[0].check)
        self.assertTrue(self.scores["T03"].turns[-1].check)
        self.assertTrue(self.scores["T03"].turns[-1].recapture)
        self.assertFalse(self.scores["short"].terminal)
        self.assertEqual(len(self.scores["short"].turns), 1)
        self.assertEqual(self.scores["short"].turns[0].reply, "e8g10")

    def test_discovery_sacrifice_and_recapture(self):
        self.assertTrue(any(t.discovered for t in self.scores["T33"].turns))
        for key in ["T34", "declined"]:
            self.assertAlmostEqual(self.scores[key].components.sacrifice, math.log1p(7))
        self.assertEqual(self.scores["T28"].turns[0].other_offer, 5)
        self.assertAlmostEqual(self.scores["T43"].components.sacrifice, math.log1p(3))

    def test_finding_moves_and_forced_prefix(self):
        self.assertTrue(all(t.weight == 0 for t in self.scores["forced"].turns[:4]))
        self.assertGreater(self.scores["forced"].difficulty, 0.8)
        self.assertGreater(self.scores["quiet"].components.execution_adjustment, 0)
        self.assertGreater(
            self.scores["quiet"].difficulty, self.scores["T06"].difficulty
        )
        self.assertGreater(self.scores["T28"].difficulty, self.scores["T03"].difficulty)

    def test_alternatives_are_scored_before_comparing_a_response(self):
        trace = self.traces["T03"]
        choice = self.scores["T03"].turns[0]
        self.assertIsNone(compare(trace, choice.move))
        match = compare(trace, choice.strongest_alternative)
        self.assertEqual(match["top"], 1)
        self.assertAlmostEqual(match["uniform"], 1 / (choice.legal - choice.accepted))
        self.assertGreaterEqual(match["checks_first"], 0)
        self.assertLessEqual(match["checks_value"], 1)
        with self.assertRaisesRegex(ValueError, "illegal"):
            compare(trace, "a1a1")
        self.assertEqual(assess(trace), self.scores["T03"])

    def test_dependent_choices_and_immobilization(self):
        easy = self.scores["T03"]
        self.assertEqual(easy.components.continuation, 0)
        self.assertEqual(self.scores["twoMates"].components.continuation, 0)
        first, second = easy.turns
        # An independent second move takes extra work even after a forced reply.
        switch = replace(second, recapture=False, switch=True)
        self.assertGreater(_continuation((first, switch), True), 0)
        self.assertEqual(_continuation((replace(first, weight=0), switch), True), 0)
        self.assertEqual(_continuation((first, replace(switch, check=False)), True), 1)
        self.assertEqual(
            _continuation((replace(first, weight=0, check=False),), True), 0
        )
        for demand in [0, 0.5, 1]:
            curve = [x / 100 + _adjustment(x / 100, demand) for x in range(2001)]
            self.assertEqual(curve, sorted(curve))
            self.assertLessEqual(curve[0], 4)

    def test_scalar_api(self):
        r = self.refs["T03"]
        self.assertEqual(
            estimate(r.fen, r.solution), round(SCALE.elo(self.scores["T03"].difficulty))
        )

    def test_reject_illegal_alternate_suffix(self):
        r = self.refs["T51"]
        with self.assertRaisesRegex(RuntimeError, "Illegal move a1a1"):
            list(
                estimate_many(
                    [{"fen": r.fen, "solutions": [r.solution, "h5e5 e9d10 a1a1"]}]
                )
            )

    def test_reject_invalid_fen_and_setup(self):
        with self.assertRaisesRegex(RuntimeError, "Invalid Standard FEN"):
            estimate("invalid", "a1a2")
        r = self.refs["T03"]
        with self.assertRaisesRegex(RuntimeError, "Illegal setup"):
            estimate(r.fen, r.solution, setup="a1a2")

    def test_invalid_late_row_leaves_no_partial_file(self):
        r = self.refs["T01"]
        with tempfile.TemporaryDirectory() as scratch:
            source = Path(scratch) / "input.jsonl"
            output = Path(scratch) / "scores.csv"
            good = json.dumps({"fen": r.fen, "solution": r.solution})
            bad = json.dumps({"fen": r.fen, "solution": "a2a1"})
            source.write_text((good + "\n") * 129 + bad, encoding="utf-8")
            command = [
                sys.executable,
                "-m",
                "tools.puzzle_difficulty",
                "--input",
                str(source),
                "--output",
                str(output),
            ]
            failed = subprocess.run(
                command, capture_output=True, text=True, check=False
            )
            self.assertNotEqual(failed.returncode, 0)
            self.assertIn("Puzzle 130 - Illegal move a2a1", failed.stderr)
            self.assertFalse(output.exists())
            output.write_text("existing", encoding="utf-8")
            refused = subprocess.run(
                command, capture_output=True, text=True, check=False
            )
            self.assertNotEqual(refused.returncode, 0)
            self.assertIn("already exists", refused.stderr)
            self.assertEqual(output.read_text(encoding="utf-8"), "existing")


if __name__ == "__main__":
    unittest.main()
