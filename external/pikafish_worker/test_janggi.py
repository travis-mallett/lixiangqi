import json
import unittest
from .ai import MoveWork
from .fairy_xiangqi import FairyXiangqiMoveEngine, strength

START = "rnba1abnr/4k4/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/4K4/RNBA1ABNR w janggi - 0 1"


class JanggiTest(unittest.TestCase):
    def test_real_engine_on_both_seats_and_restricted_pass(self):
        engine = FairyXiangqiMoveEngine("janggi")
        try:
            for level, history, permitted in [(1, (), ("a4b4", "e2e2")), (10, ("a4b4",), ("e9e9",))]:
                work = MoveWork("Janggi01", level, START, history, ruleset="janggi-v1",
                                legal_moves=permitted, variant="janggi")
                job = {"version": 2, "type": "move", "gameId": work.game_id, "requestId": "JanggiReq001",
                       "turnKey": work.computed_turn_key, "level": level,
                       "position": {"variant": "janggi", "ruleset": work.ruleset, "initialFen": START,
                                    "moves": list(history), "legalMoves": list(permitted)}}
                parsed = MoveWork.parse_v2(json.dumps(job))
                self.assertIn(engine.best_move(parsed, strength(level)), permitted)
        finally:
            engine.close()
