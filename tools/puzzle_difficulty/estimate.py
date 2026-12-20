"""Estimate an initial Elo without opening a database or launching an engine."""

from __future__ import annotations

from collections.abc import Iterable, Iterator, Sequence
from dataclasses import dataclass

from .model import Assessment, assess
from .replay import DEFAULT_JOBS, Puzzle, replay
from .scale import SCALE

Line = str | Sequence[str]


@dataclass(frozen=True)
class Estimate:
    id: str
    assessment: Assessment

    @property
    def elo(self) -> int:
        return round(SCALE.elo(self.assessment.difficulty))


def estimate_many(
    puzzles: Iterable[Puzzle], *, jobs: int = DEFAULT_JOBS
) -> Iterator[Estimate]:
    """Process the batch in input order with one invocation of the native rules."""
    for key, trace in replay(puzzles, jobs):
        yield Estimate(key, assess(trace))


def estimate(
    fen: str,
    solution: Line,
    *,
    alternatives: Iterable[Line] = (),
    setup: str | None = None,
) -> int:
    """Score one position. Each supplied line starts with the solver's first move."""
    request = {"fen": fen, "solutions": [solution, *alternatives]}
    if setup is not None:
        request["setup"] = setup
    (result,) = estimate_many([request], jobs=1)
    return result.elo
