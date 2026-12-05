import unittest
from dataclasses import replace

from .ai import MoveWork
from .junglefish import JungleFishMoveEngine, strength

START = "l5t/1d3c1/r1p1w1e/7/7/7/E1W1P1R/1C3D1/T5L w jungle - 0 1"


class JungleFishTest(unittest.TestCase):
    def test_shared_binary_plays_every_level_with_authoritative_searchmoves(self):
        engine = JungleFishMoveEngine()
        self.addCleanup(engine.close)
        work = MoveWork(game_id="JngTest1", level=1, initial_fen=START, moves=(),
                        variant="jungle", ruleset="jungle-v1", legal_moves=("a1a2", "g1g2"))
        for level in range(1, 11):
            task = replace(work, level=level)
            with self.subTest(level=level):
                self.assertIn(engine.best_move(task, strength(level)), work.legal_moves)
        win = replace(work, initial_fen="7/3C3/e6/7/7/7/7/7/7 w jungle - 0 1",
                      level=10, legal_moves=("d8d9", "d8c8"))
        self.assertEqual(engine.best_move(win, strength(10)), "d8d9")

    def test_beginner_varies_by_game_and_retries_are_deterministic(self):
        engine = JungleFishMoveEngine()
        choices = set()
        for i in range(12):
            work = MoveWork(game_id=f"Jng{i:05}", level=1, initial_fen=START, moves=(), variant="jungle",
                            ruleset="jungle-v1", legal_moves=("a1a2", "g1g2", "b2b3"))
            selected = engine.best_move(work, strength(1))
            self.assertEqual(engine.best_move(work, strength(1)), selected)
            choices.add(selected)
        self.assertEqual(len(choices), 3)
        self.assertIsNone(engine.process)
