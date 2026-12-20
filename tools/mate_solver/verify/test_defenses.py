#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Black-box tests for the per-defense reference and optional candidate measurements."""

import argparse
import json
import subprocess
import unittest
from pathlib import Path

STALE = "4k4/9/9/9/9/8R/9/9/9/3K5 w - - 0 1"
CASES = [
    ("stale", STALE, "i4e4", 1),
    ("reverse", STALE, "i4e4 e9f9", 1),
    ("mixed", "3akaR2/5R3/4b3r/4p3p/pn7/4P4/P7P/1r1cB1N2/4N1C2/2BAKA3 b - - 0 29",
     "i7h7 f8f9 e9e8 f9e9", 1),
    ("clock", "5a3/3kc4/4ba3/9/6b2/9/4R4/4B4/3rA4/2B1KA3 w - - 150 111",
     "e3e4 e8e4 c0a2 d8d9", 2),
    ("two", "2baka3/8R/N6C1/2p2r3/9/9/9/4B4/9/2BAKA3 b - - 11 28", "f6f7 h7h9", 2),
    ("three", "2bakab2/r8/9/p1N3p1p/9/P8/8P/R3n1r2/9/3AKAN1R w - - 2 19", "c6e7 e2g1", 3),
    ("long", "2R6/4ak3/9/p5p2/9/3r5/8p/9/2N2c3/4KAr2 w - - 4 34",
     "c1e2 d4e4 e0e1 f1i1 e1d1 e4e2 c9g9 g0g4 g9g8 f8f7", 19),
    ("hard", "9/5k3/9/p7p/9/9/2R5P/r1p6/3KA4/5A1N1 w - - 5 33", "e1d2 a2a1", 11),
]
OPTIONS = None


def tsv(rows):
    return "".join("\t".join(map(str, row)) + "\n" for row in rows)


def invoke(args, rows=CASES, success=True):
    result = subprocess.run(args, input=tsv(rows), text=True, capture_output=True, timeout=60)
    if not success:
        if result.returncode != 1:
            raise AssertionError((result.returncode, result.stdout, result.stderr))
        return
    if result.returncode != 0:
        raise AssertionError(result.stderr)
    records = [json.loads(line) for line in result.stdout.splitlines()]
    table = {}
    for (key, fen, moves, turns), row in zip(rows, records, strict=True):
        expected = dict(id=key, fen=fen, moves=moves.split(), remaining=turns)
        if not all(row[field] == value for field, value in expected.items()):
            raise AssertionError((expected, row))
        table[key] = row
    return table


class DefenseTests(unittest.TestCase):
    def test_reference(self):
        table = invoke([OPTIONS.reference])
        self.assertEqual(table["stale"]["defenses"], {"e9f9": 1})
        self.assertEqual(table["reverse"]["defenses"]["e4e8"], 0)
        self.assertEqual(table["mixed"]["defenses"], {"e8d8": 0, "e8f8": 1})
        self.assertEqual(table["clock"]["defenses"], {"a2c0": 1, "a2c4": 1})
        self.assertEqual(table["two"]["defenses"], {"f9e8": 0})
        self.assertEqual(table["three"]["defenses"], {"e0e1": 3})
        self.assertEqual(table["long"]["defenses"]["g8g7"], 0)
        self.assertEqual(table["hard"]["defenses"], {"d1d0": -1})
        for row in table.values():
            candidates = row["defenses"]
            self.assertEqual(candidates.keys(), row["nodes"].keys())
            self.assertTrue(all(1 <= nodes <= row["limit"] for nodes in row["nodes"].values()))
            self.assertTrue(all(-1 <= result <= row["remaining"] for result in candidates.values()))
            status = "loss" if 0 in candidates.values() else "unknown" if -1 in candidates.values() else "win"
            self.assertEqual(row["status"], status)

    def test_root_isolation(self):
        # Reverse roles and repeat the same board to expose leaked entries or hints.
        rows = [CASES[0], CASES[1], ("other", *CASES[0][1:])]
        table = invoke([OPTIONS.reference], rows)
        for key in ("defenses", "status", "nodes"):
            self.assertEqual(table["stale"][key], table["other"][key])
        rows = [CASES[5], ("again", *CASES[5][1:])]
        table = invoke([OPTIONS.reference], rows)
        self.assertEqual(table["three"]["nodes"], table["again"]["nodes"])

    def test_limit_is_unknown(self):
        table = invoke([OPTIONS.reference, "1"])
        for row in table.values():
            self.assertTrue(all(value == 1 for value in row["nodes"].values()))
        self.assertEqual(table["mixed"]["defenses"], {"e8d8": -1, "e8f8": -1})
        self.assertEqual(table["mixed"]["status"], "unknown")
        self.assertEqual(table["three"]["status"], "unknown")
        self.assertEqual(table["reverse"]["status"], "loss")
        upper = invoke([OPTIONS.reference, str(1 << 60)], [("maximum", STALE, "i4e4", 48)])
        self.assertEqual(upper["maximum"]["status"], "win")

    def test_rejects_invalid_inputs(self):
        for effort in ("0", "-1", "1.5", "1x", str((1 << 60) + 1), str(1 << 128)):
            with self.subTest(effort=effort):
                invoke([OPTIONS.reference, effort], [CASES[0]], False)
        for rows in ([], [CASES[0]] * 2, [(*CASES[0], "extra")], [("x", STALE, "", 1)],
                     [("x", STALE, "i4e4", 0)], [("x", STALE, "i4e4", 49)],
                     [("x", STALE, "i4e4 e9f9 e4e8", 2)], [("x", STALE, "a0a1", 2)],
                     [('x"', STALE, "i4e4", 1)], [("x", "bad fen", "i4e4", 1)]):
            with self.subTest(rows=rows):
                invoke([OPTIONS.reference], rows, False)

    def test_features(self):
        if not OPTIONS.features:
            self.skipTest("supply --features to check candidate measurements")
        plain = invoke([OPTIONS.features])
        ref = invoke([OPTIONS.reference])
        for key, row in plain.items():
            self.assertEqual(row["features"].keys(), ref[key]["defenses"].keys())
            self.assertNotIn("status", row)
            self.assertNotIn("neuralUs", row)
        # Neither check mates the king. The only immediate victory is quiet.
        stale = plain["stale"]["features"]["e9f9"]
        self.assertEqual((stale["minMob"], stale["minQuiet"], stale["immediate"]), (1, 0, 1))
        self.assertEqual(plain["reverse"]["features"]["e4e8"]["terminal"], 1)
        self.assertNotIn("guard", stale)
        if OPTIONS.network:
            with_net = invoke([OPTIONS.features, OPTIONS.network])
            for key, row in with_net.items():
                self.assertGreaterEqual(row["neuralUs"], 0)
                for move, values in row["features"].items():
                    for field in ("raw", "nn", "guard", "bound", "effort"):
                        self.assertIsInstance(values.pop(field), int)
                    self.assertEqual(values, plain[key]["features"][move])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference", type=Path, required=True)
    parser.add_argument("--features", type=Path)
    parser.add_argument("--network", type=Path)
    OPTIONS = parser.parse_args()
    unittest.main(argv=["defenses"], verbosity=2)
