from __future__ import annotations

import json
import random
import unittest
from dataclasses import replace
from unittest.mock import Mock, call, patch

from external.pikafish_worker.ai import (
    STRENGTH_PROFILES,
    AiWorker,
    MoveWork,
    PikafishMoveEngine,
)
from tools.xiangqi_data.pikafish import Pikafish

START = "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1"
TURN = MoveWork(
    "abcd1234", 5, START, (), request_id="request12345",
    ruleset="tiantian-v1", legal_moves=("a4a5",),
)


def request(work: MoveWork = TURN) -> str:
    return json.dumps({
        "version": 2,
        "type": "move",
        "requestId": work.request_id,
        "gameId": work.game_id,
        "turnKey": work.computed_turn_key,
        "level": work.level,
        "position": {
            "variant": work.variant,
            "initialFen": work.initial_fen,
            "moves": work.moves,
            "ruleset": work.ruleset,
            "legalMoves": work.legal_moves,
        },
    })


class PikafishAiWorkerTest(unittest.TestCase):
    def setUp(self) -> None:
        self.enterContext(patch("external.pikafish_worker.ai.choose_opening_move", return_value=None))

    def test_tiantian_turn_key_matches_server_and_includes_policy(self) -> None:
        work = MoveWork(
            "aikey001", 5,
            START,
            (), ruleset="tiantian-v1", legal_moves=("a4a5",),
        )
        self.assertEqual("7a1db703beeda4a3b9871eae7b6dd66025e95bbd0663b172d975bd02e1126d49", work.computed_turn_key)

    def test_search_is_restricted_to_server_permitted_moves(self) -> None:
        for level in (1, 9):
            engine = PikafishMoveEngine()
            engine._ensure_started = Mock()
            engine._send = Mock()
            engine._read_until = Mock()
            engine._read_line = Mock(side_effect=("bestmove a0a1",))
            work = MoveWork("abcd1234", level, START, (), ruleset="tiantian-v1", legal_moves=("b1c3",))
            self.assertEqual("b1c3", engine.best_move(work, STRENGTH_PROFILES[level - 1]))
            self.assertIn(call(f"go nodes {STRENGTH_PROFILES[level - 1].nodes} searchmoves b0c2"), engine._send.call_args_list)

    def test_engine_draw_does_not_override_site_adjudication(self) -> None:
        engine = PikafishMoveEngine()
        work = MoveWork("abcd1234", 9, START, (), ruleset="tiantian-v1", legal_moves=("b1c3",))
        self.assertEqual("b1c3", engine._permitted_result(None, work))

    def test_accepts_standard_and_custom_positions_for_either_side(self) -> None:
        for fen, moves, allowed, engine_moves in (
            (START, ("h3e3", "h8e8"), ("a4a5",), " moves h2e2 h7e7"),
            ("4k4/9/9/9/9/9/3R5/R8/9/5K3 w - - 0 1", (), ("a3e3",), ""),
            ("5k3/9/r8/3r5/9/9/9/9/9/4K4 b - - 3 12", (), ("a8e8",), ""),
        ):
            with self.subTest(fen=fen):
                work = replace(TURN, initial_fen=fen, moves=moves, legal_moves=allowed)
                parsed = MoveWork.parse_v2(request(work))
                self.assertEqual(parsed, replace(work, turn_key=work.computed_turn_key))
                self.assertEqual(
                    PikafishMoveEngine()._position_command(parsed),
                    f"position fen {fen}{engine_moves}",
                )

    def test_requires_a_native_six_field_xiangqi_position(self) -> None:
        placement = START.split()[0]
        for bad in (
            START + "\n", START + "\r", START + "\0", START + " setoption",
            " " + START, START + " ", START.replace(" w", "  w"),
            START.replace(" w", "\tw"), START.replace(" w", "\nw"),
            START.replace(" w", " r"), START.replace(" - -", " j -"),
            START.replace(" - -", " - a"), START.rsplit(" ", 1)[0],
            START.replace("0 1", "-1 1"), START.replace("0 1", "0 0"),
            START.replace("0 1", "0 2147483648"), START.replace("0 1", "0 １"),
            START.replace("r", "q", 1), START.replace("n", "h", 1),
            START.replace("c", "x", 1), START.replace("R", "M", 1),
            START.replace("/9/", "/8/", 1), START.replace("/9/", "/9k/", 1),
            START.replace("/9/", "/18/", 1), START.replace("/9/", "//", 1),
            START.replace("/9/", "/", 1), START.replace("/9/", "/9/9/", 1),
            "8/8/8/8/8/8/8/8 w - - 0 1", placement,
        ):
            with self.subTest(fen=bad), self.assertRaisesRegex(ValueError, "FEN|control"):
                MoveWork.parse_v2(request(replace(TURN, initial_fen=bad)))

    def test_history_and_search_moves_require_complete_coordinate_tokens(self) -> None:
        for token in ("", "a0b1", "a11a1", "h3e3 ", " h3e3", "a1a2\n", "a1\ra2", "a1\0a2",
                      "a1\ta2", "a1a2 b1b2", "a1j2", "a１a2", "a1a2q", "0000"):
            with self.subTest(token=token):
                work = replace(TURN, moves=(token,))
                with self.assertRaisesRegex(ValueError, "coordinates"):
                    MoveWork.parse_v2(request(work))
                with self.assertRaises(ValueError):
                    PikafishMoveEngine()._position_command(work)
                for ruleset in (None, "tiantian-v1"):
                    with self.assertRaisesRegex(ValueError, "coordinates"):
                        MoveWork.parse_v2(request(replace(TURN, ruleset=ruleset, legal_moves=(token,))))
        for field in ("moves", "legalMoves"):
            for bad in ("a4a5", [None], [1], {}, [] if field == "legalMoves" else None):
                value = json.loads(request())
                value["position"][field] = bad
                with self.subTest(field=field, value=bad), self.assertRaises(ValueError):
                    MoveWork.parse_v2(json.dumps(value))

    def test_uci_writers_reject_control_characters_before_writing(self) -> None:
        for engine in (PikafishMoveEngine(), Pikafish()):
            engine.process = Mock()
            engine.process.poll.return_value = None
            stream = engine.process.stdin
            for number in (*range(32), *range(127, 160), 0x2028, 0x2029):
                with self.subTest(engine=type(engine), number=number), self.assertRaises(ValueError):
                    engine._send("position fen " + START + chr(number))
            stream.write.assert_not_called()
            stream.flush.assert_not_called()
            engine._send("isready")
            stream.write.assert_called_once_with("isready\n")
            stream.flush.assert_called_once_with()
            engine.process = None

    def test_subscription_announces_readiness_and_only_consumes_versioned_work(self) -> None:
        worker = AiWorker("127.0.0.1", 6379)
        publisher, subscriber = Mock(), Mock()
        subscriber.execute.return_value = ["subscribe", worker.V2_REQUEST_CHANNEL, 1]
        messages = [
            ["message", "other", "ignored"],
            ["message", worker.V2_REQUEST_CHANNEL, request()],
        ]
        with (
            patch("external.pikafish_worker.ai.RedisConnection", side_effect=[publisher, subscriber]),
            patch("external.pikafish_worker.ai._read_resp", side_effect=messages),
            patch.object(worker, "_process") as process,
            self.assertRaises(StopIteration),
        ):
            worker.run()
        subscriber.execute.assert_called_once_with("SUBSCRIBE", worker.V2_REQUEST_CHANNEL)
        publisher.execute.assert_called_once_with(
            "PUBLISH", worker.V2_RESULT_CHANNEL, json.dumps({"version": 2, "type": "workerReady"})
        )
        process.assert_called_once_with(request())
        publisher.close.assert_called_once()
        subscriber.close.assert_called_once()

    def test_invalid_position_does_not_reserve_or_search_a_turn(self) -> None:
        worker = AiWorker.__new__(AiWorker)
        worker.publisher = Mock()
        worker.engine = Mock()
        with patch("builtins.print"):
            worker._process(request(replace(TURN, initial_fen=START + "\n")))
        worker.publisher.execute.assert_not_called()
        worker.engine.best_move.assert_not_called()

    def test_parses_and_verifies_versioned_move_work(self) -> None:
        work = MoveWork(
            "abcd1234",
            5,
            START,
            ("h3e3", "h8e8"),
            request_id="request12345",
        )
        payload = json.dumps(
            {
                "version": 2,
                "type": "move",
                "requestId": work.request_id,
                "gameId": work.game_id,
                "turnKey": work.computed_turn_key,
                "level": work.level,
                "position": {
                    "variant": "xiangqi",
                    "initialFen": work.initial_fen,
                    "moves": list(work.moves),
                },
            }
        )

        parsed = MoveWork.parse_v2(payload)

        self.assertEqual(work.game_id, parsed.game_id)
        self.assertEqual(work.request_id, parsed.request_id)
        self.assertEqual(work.computed_turn_key, parsed.turn_key)

    def test_turn_key_matches_the_server_contract_vector(self) -> None:
        work = MoveWork(
            "aikey001",
            5,
            START,
            (),
        )

        self.assertEqual(
            "642cc6d1a03e937016a7bd812d2b964ec0aa573ac0cea610f5230e4a6fe731f5",
            work.computed_turn_key,
        )

    def test_rejects_a_versioned_work_identity_mismatch(self) -> None:
        valid_key = "0" * 64
        payload = json.dumps(
            {
                "version": 2,
                "type": "move",
                "requestId": "request12345",
                "gameId": "abcd1234",
                "turnKey": valid_key,
                "level": 5,
                "position": {
                    "variant": "xiangqi",
                    "initialFen": START,
                    "moves": [],
                },
            }
        )

        with self.assertRaisesRegex(ValueError, "turn key"):
            MoveWork.parse_v2(payload)

    def test_rejects_malformed_versioned_identity_fields(self) -> None:
        payload = {
            "version": 2,
            "type": "move",
            "requestId": "short",
            "gameId": "abcd1234",
            "turnKey": "0" * 64,
            "level": 5,
            "position": {
                "variant": "xiangqi",
                "initialFen": START,
                "moves": [],
            },
        }

        with self.assertRaisesRegex(ValueError, "request ID"):
            MoveWork.parse_v2(json.dumps(payload))

    def test_converts_canonical_coordinates_at_the_uci_boundary(self) -> None:
        self.assertEqual("a0a9", PikafishMoveEngine._to_engine_move("a1a10"))
        self.assertEqual("i10i1", PikafishMoveEngine._to_ui_move("i9i0"))

    def test_strength_profiles_span_sampling_then_search_work(self) -> None:
        self.assertEqual(720, len(STRENGTH_PROFILES))
        self.assertEqual((149, 16, 9.5, 600), tuple(vars(STRENGTH_PROFILES[0]).values()))
        for previous, current in zip(STRENGTH_PROFILES[:8], STRENGTH_PROFILES[1:9]):
            self.assertGreater(previous.nodes, current.nodes)
            self.assertGreater(previous.multi_pv, current.multi_pv)
            self.assertGreater(previous.expected_rank, current.expected_rank)
        profiles = STRENGTH_PROFILES[8:]
        self.assertEqual(1, profiles[0].nodes)
        self.assertEqual(5_000_000, profiles[-1].nodes)
        self.assertTrue(all(p.multi_pv == 1 and p.expected_rank == 1 for p in profiles))
        self.assertTrue(all(a.nodes < b.nodes for a, b in zip(profiles, profiles[1:])))
        # Inverting the rounded budgets recovers uniform normalized strength.
        denominator = 1 - (701 / 5_000_700) ** 0.30
        for i, profile in enumerate(profiles):
            fraction = (1 - (701 / (profile.nodes + 700)) ** 0.30) / denominator
            self.assertAlmostEqual(i / 711, fraction, delta=0.00025)

    def test_weak_move_sampling_is_seed_reproducible(self) -> None:
        candidates = {1: "a0a1", 2: "b0b1", 3: "c0c1"}
        first = PikafishMoveEngine._sample_adjacent_rank(candidates, 1.8, random.Random(3))
        second = PikafishMoveEngine._sample_adjacent_rank(candidates, 1.8, random.Random(3))
        self.assertEqual(first, second)

    def test_level_nine_uses_fixed_work_and_the_engine_best_move(self) -> None:
        engine = PikafishMoveEngine()
        engine._ensure_started = Mock()
        engine._send = Mock()
        engine._read_until = Mock()
        engine._read_line = Mock(
            side_effect=(
                "info depth 22 multipv 1 score cp 40 wdl 500 400 100 pv a0a1",
                "bestmove a0a1",
            )
        )

        move = engine.best_move(
            MoveWork("abcd1234", 9, START, ()), STRENGTH_PROFILES[8]
        )

        self.assertEqual("a1a2", move)
        self.assertIn(call("setoption name MultiPV value 1"), engine._send.call_args_list)
        self.assertIn(call("go nodes 1"), engine._send.call_args_list)

    def test_profile_rejects_levels_outside_the_public_range(self) -> None:
        with self.assertRaisesRegex(ValueError, "Unsupported computer level"):
            AiWorker._profile(0)
        with self.assertRaisesRegex(ValueError, "Unsupported computer level"):
            AiWorker._profile(721)

    def test_lease_has_headroom_over_the_cold_engine_deadline(self) -> None:
        self.assertGreaterEqual(
            AiWorker.LEASE_SECONDS,
            PikafishMoveEngine.MAX_COLD_WORK_SECONDS * 2,
        )

    def test_releases_deduplication_lock_when_engine_fails(self) -> None:
        worker = AiWorker.__new__(AiWorker)
        worker.publisher = Mock()
        worker.publisher.execute.side_effect = lambda *args: "OK" if args[0] == "SET" else 1
        worker.engine = Mock()
        worker.engine.best_move.side_effect = RuntimeError("Pikafish stopped")

        worker._process(request())

        release = worker.publisher.execute.call_args_list[-1].args
        self.assertEqual("EVAL", release[0])
        self.assertEqual("lixiangqi:ai:abcd1234:request12345", release[3])

    def test_versioned_success_echoes_identity_and_caches_its_owned_result(self) -> None:
        worker = AiWorker.__new__(AiWorker)
        worker.publisher = Mock()

        def execute(*args: str) -> object:
            if args[0] == "GET":
                return None
            if args[0] in {"SET", "EVAL"}:
                return "OK"
            return 1

        worker.publisher.execute.side_effect = execute
        worker.engine = Mock()
        worker.engine.best_move.return_value = "a1a2"
        work = replace(TURN, legal_moves=("a1a2",))
        worker._process(request(work))

        completed = worker.publisher.execute.call_args_list[-2].args
        self.assertEqual("EVAL", completed[0])
        self.assertEqual(f"lixiangqi:ai:{work.game_id}:{work.request_id}", completed[3])
        self.assertEqual(f"done:a1a2", completed[5])
        published = worker.publisher.execute.call_args_list[-1].args
        self.assertEqual(("PUBLISH", AiWorker.V2_RESULT_CHANNEL), published[:2])
        result = json.loads(published[2])
        self.assertEqual("move", result["type"])
        self.assertEqual(work.request_id, result["requestId"])
        self.assertEqual(work.computed_turn_key, result["turnKey"])
        self.assertEqual(4, worker.publisher.execute.call_count)

    def test_versioned_duplicate_republishes_the_cached_result_without_computing(self) -> None:
        worker = AiWorker.__new__(AiWorker)
        worker.publisher = Mock()
        worker.publisher.execute.side_effect = ("done:a1a2", 1)
        worker.engine = Mock()
        work = replace(TURN, legal_moves=("a1a2",))
        worker._process(request(work))

        worker.engine.best_move.assert_not_called()
        self.assertEqual(
            ("GET", f"lixiangqi:ai:{work.game_id}:{work.request_id}"),
            worker.publisher.execute.call_args_list[0].args,
        )
        result = json.loads(worker.publisher.execute.call_args_list[1].args[2])
        self.assertEqual("a1a2", result["move"])

    def test_lease_contention_neither_computes_nor_releases_another_lease(self) -> None:
        worker = AiWorker.__new__(AiWorker)
        worker.publisher = Mock()
        worker.publisher.execute.return_value = None
        worker.engine = Mock()

        worker._process(request())

        worker.engine.best_move.assert_not_called()
        self.assertEqual(["GET", "SET"], [c.args[0] for c in worker.publisher.execute.call_args_list])

    def test_surfaces_redis_disconnect_for_the_reconnect_loop(self) -> None:
        worker = AiWorker.__new__(AiWorker)
        worker.publisher = Mock()
        worker.publisher.execute.side_effect = ConnectionError("Redis disconnected")
        worker.engine = Mock()

        with self.assertRaises(ConnectionError):
            worker._process(request())


if __name__ == "__main__":
    unittest.main()
