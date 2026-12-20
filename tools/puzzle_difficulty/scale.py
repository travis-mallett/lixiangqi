"""A single monotone mapping to approximate Tiantian Elo."""

from __future__ import annotations

from dataclasses import dataclass
from math import expm1, log


@dataclass(frozen=True)
class Scale:
    midpoint: float
    shape: float

    def elo(self, difficulty: float) -> float:
        """Set the floor at 50, reach 1525 at midpoint, approach 3000 smoothly."""
        return 50 - 2950 * expm1(-log(2) * (difficulty / self.midpoint) ** self.shape)


# Reproduce these two constants with python -m tools.puzzle_difficulty.validate.
SCALE = Scale(6.95, 2.9)
