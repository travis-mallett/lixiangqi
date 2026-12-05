"""JungleFish uses the browser engine core with one search thread per move-service job."""
import hashlib
import os
from pathlib import Path
import random
import re
import shutil

from .ai import MoveWork, PikafishMoveEngine, StrengthProfile


def strength(level: int) -> StrengthProfile:
    if type(level) is not int or not 1 <= level <= 10:
        raise ValueError("JungleFish level must be between 1 and 10")
    nodes = (1, 100, 350, 800, 2500, 7000, 25000, 80000, 250000, 850000)[level - 1]
    return StrengthProfile(nodes, 1, 1.0)


class JungleFishMoveEngine(PikafishMoveEngine):
    HASH_MB = 2
    _ui_move = _engine_move = re.compile(r"^[a-g][1-9][a-g][1-9]$")

    def __init__(self):
        super().__init__()
        self.executable = Path(os.environ.get("LIXIANGQI_NODE") or shutil.which("node") or "node")

    def _executable_command(self) -> list[str]:
        script = Path(os.environ.get("LIXIANGQI_JUNGLEFISH") or Path(__file__).resolve().parents[2] / "public/junglefish/uci.mjs")
        return [str(self.executable), str(script)]

    def _to_engine_move(self, move: str) -> str:
        if not self._ui_move.fullmatch(move):
            raise ValueError(f"Invalid Jungle Chess move: {move}")
        return move

    _to_ui_move = _to_engine_move

    def _permitted_result(self, move: str | None, work: MoveWork) -> str:
        if not work.legal_moves or move not in work.legal_moves:
            raise RuntimeError("JungleFish returned an illegal move")
        return move

    def best_move(self, work: MoveWork, profile: StrengthProfile) -> str | None:
        if work.variant != "jungle" or work.ruleset != "jungle-v1" or not work.legal_moves:
            raise ValueError("JungleFish needs the authoritative Jungle position and permitted moves")
        if work.level <= 4:
            # A first-time player gets real opportunities to capture and enter the den.
            # Retry of the same job must still choose the same move.
            seed = hashlib.sha256(f"{work.game_id}|{work.initial_fen}|{work.moves}|{work.level}".encode()).digest()
            chooser = random.Random(seed)
            if chooser.random() < (1.0, .70, .40, .15)[work.level - 1]:
                return chooser.choice(work.legal_moves)
        return super().best_move(work, profile)
