"""Human decision cues. Everything below operates on replayed moves only."""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass
from math import exp, fsum, log, log1p, sqrt
from typing import NamedTuple


class Candidate(NamedTuple):
    # Trace.java emits one of these for each legal solver move.
    move: str
    value: int
    captured: int
    check: bool
    exposed: bool
    discovered: bool
    advance: int
    approach: int


def _target(move: str) -> str:
    return move[3:] if move.startswith("10", 1) else move[2:]


@dataclass(frozen=True, slots=True)
class Decision:
    move: str
    legal: int
    accepted: int
    replies: int
    reply: str | None
    in_check: bool
    check: bool
    discovered: bool
    recapture: bool
    switch: bool
    competing_checks: int
    safe_checks: int
    profitable_captures: int
    available_gain: int
    captured: int
    net_gain: int
    direct_offer: int
    other_offer: int
    strongest_alternative: str | None
    branch_weight: float
    surprise: float
    distractors: float
    preparation: float
    weight: float


def _paths(
    step: dict, previous: str | None = None, last: str | None = None
) -> Iterator[tuple[float, tuple[Decision, ...], bool]]:
    """Weight each solver choice once, regardless of the number of lines below it."""
    branches = {b["move"]: b for b in step["branches"]}
    accepted, others = {}, []
    strongest = (0.0, None)
    checks = exposed_checks = captures = free_value = 0
    check_works = capture_works = False
    for row in step["choices"]:
        c = Candidate(*row)
        gain = c.captured - c.value * c.exposed
        same = c.move[: 3 if c.move.startswith("10", 1) else 2] == previous
        retake = c.captured > 0 and _target(c.move) == last
        # Relative salience of a candidate in a first scan. These are priors,
        # not observations of a population or estimates of playing strength.
        attention = exp(
            2.5 * c.check
            + (c.captured > 0)
            + 0.2 * gain
            + 0.55 * same
            + 1.1 * retake
            - 0.85 * c.discovered
            + 0.04 * c.advance
            + 0.06 * c.approach
        )
        if c.move in branches:
            accepted[c.move] = c, retake, same, attention
            check_works |= c.check
            capture_works |= c.captured > 0
        else:
            others.append(attention)
            strongest = max(strongest, (attention, c.move))
            checks += c.check
            exposed_checks += c.check and c.exposed
            captures += gain > 0
            free_value += max(0, gain)

    # Negative log mass assigned to ANY accepted continuation. fsum keeps
    # the result independent of the legal move enumeration order.
    mass = fsum(choice[-1] for choice in accepted.values())
    surprise = log1p(fsum(others) / mass)
    count = len(accepted)
    distractors = log1p(
        (checks - 0.6 * exposed_checks + 0.3 * captures + 0.05 * free_value) / count
    )
    for move, branch in branches.items():
        chosen, recapture, continues, attention = accepted[move]
        weight = (
            (0.4 if recapture else 1.0) * (0.6 if step["checked"] else 1.0)
            if others
            else 0.0
        )
        # A capture or several correct options can cue a non-checking key.
        preparation = 0.0
        if others and not (check_works or recapture or step["checked"]):
            cue = 1 / 3 if capture_works else (1.0 if checks else 0.5)
            role = min(1.0, chosen.value / 4) if chosen.value else 0.5
            preparation = cue * role / sqrt(count)
        share = attention / mass
        turn = Decision(
            move=move,
            legal=len(step["choices"]),
            accepted=count,
            replies=branch["replies"],
            reply=branch["reply"],
            in_check=step["checked"],
            check=chosen.check,
            discovered=chosen.discovered,
            recapture=recapture,
            switch=bool(previous and not continues and not recapture),
            competing_checks=checks,
            safe_checks=checks - exposed_checks,
            profitable_captures=captures,
            available_gain=free_value,
            captured=chosen.captured,
            net_gain=chosen.captured - branch["captured"],
            direct_offer=max(0, branch["direct"] - chosen.captured),
            other_offer=max(0, branch["elsewhere"] - chosen.captured),
            strongest_alternative=strongest[1],
            branch_weight=share,
            surprise=surprise,
            distractors=distractors,
            preparation=preparation,
            weight=weight,
        )
        if branch["next"] is None:
            yield share, (turn,), branch["replies"] == 0
        else:
            for probability, tail, terminal in _paths(
                branch["next"], _target(move), _target(branch["reply"])
            ):
                yield share * probability, (turn, *tail), terminal


class Components(NamedTuple):
    cumulative: float
    execution_adjustment: float
    peak: float
    preparation: float
    sacrifice: float
    pressure: float
    objective: float
    continuation: float = 0.0


@dataclass(frozen=True, slots=True)
class Assessment:
    terminal: bool
    turns: tuple[Decision, ...]
    paths: int
    counterchecks: int
    components: Components

    @property
    def base_difficulty(self) -> float:
        """Work before the adjustment for finding a sequence in mixed training."""
        return fsum(self.components[:-1])

    @property
    def difficulty(self) -> float:
        return self.base_difficulty + self.components.continuation


def _continuation(turns: tuple[Decision, ...], terminal: bool) -> float:
    """How much of a plan must be found beyond the first independent choice?"""
    choices = [t for t in turns if t.weight and not t.recapture]
    if not choices:
        return 0.0
    # Recognizing a non-checking immobilization means ruling out every reply.
    # Even several accepted finishing moves can share this hidden requirement.
    if terminal and turns[-1].weight and not turns[-1].check:
        return 1.0
    later = fsum(t.weight for t in choices[1:])
    first = choices[0]
    if not terminal and not (first.check or first.captured or first.in_check):
        # A quiet material tactic also requires identifying the intended gain.
        later += 1
    return min(1.0, 0.25 + 0.55 * log1p(later)) if later else 0.0


def _adjustment(base: float, demand: float) -> float:
    # Bound the correction so already complex positions retain resolution.
    # For any fixed demand in [0,1], base + adjustment increases with base.
    return 4 * demand / (1 + (base / 5.6) ** 4)


def _line(turns: tuple[Decision, ...], terminal: bool, checks: int) -> Components:
    cumulative = peak = preparation = sacrifice = depth = 0.0
    balance = 0
    for i, t in enumerate(turns):
        # Discount only gains in this line that survive the enemy response.
        # Both the input material imbalance and prior game history are irrelevant.
        banked = max(0, min(balance, balance + t.net_gain))
        balance += t.net_gain
        if not t.weight:
            continue
        # Forced plies contribute nothing and cannot hide a difficult later decision.
        discount = 0.70**depth
        visibility = 1.0 if depth == 0 else 0.5 * 0.80**depth
        width = log(t.replies) if t.reply else 0.0
        # Strong competing moves at the first decision matter disproportionately.
        start = 0.15 * min(6, t.safe_checks / t.accepted) if depth == 0 else 0.0
        following = turns[i + 1] if i + 1 < len(turns) else None
        recovered = following.captured if following and following.recapture else 0
        loss = log1p(max(0, -t.net_gain - recovered))
        if terminal:
            # The defense can decline an offer. Incidental captures elsewhere
            # deserve less weight unless the solution actually concedes them.
            loss = max(loss, log1p(t.direct_offer), 0.5 * log1p(t.other_offer))
            if i == len(turns) - 2 and turns[-1].recapture:
                loss *= 0.3
            # A non-checking key still has to be found when the opponent has
            # very little freedom, but there is less to calculate afterwards.
            freedom = (
                min(1.0, max(0.35, t.replies / 18))
                if t.preparation and t.replies
                else 1.0
            )
            work = (
                0.25 * t.surprise
                + 0.8 * t.distractors
                + 0.55 * t.switch
                + 0.15 * t.discovered
                + 0.12 * width
                + 0.2
            )
            cost = discount * t.weight * freedom * work * max(0.5, 1 - 0.075 * banked)
            peak = max(peak, 0.5 * cost)
            cost += start * t.weight * freedom
            preparation = max(preparation, 2.25 * visibility * t.preparation * freedom)
            sacrifice = max(sacrifice, loss)
        else:
            # With no terminal finish, finding the profitable move matters
            # more, and routine exchanges should rarely look like sacrifices.
            work = (
                0.4 * t.surprise
                + 0.6 * t.distractors
                + 0.75 * t.switch
                + 0.1 * width
                + 0.25
                - 0.15 * t.captured
                + 0.25 * (t.captured > 0)
                + 0.4 * (t.preparation > 0 and not t.captured)
            )
            if depth == 0:
                start += 0.15 * min(15, t.available_gain / t.accepted)
            cost = discount * t.weight * (max(0.1, work) + start)
            preparation = max(preparation, visibility * t.preparation)
            sacrifice = max(sacrifice, 0.3 * 0.80**depth * loss)
        cumulative += cost
        depth += t.weight
    # Having less to calculate cannot erase the need to select each correct
    # move. Keep the undiscounted surprise term as a lower bound on work.
    finding = 0.25 * fsum(t.weight * t.surprise for t in turns)
    execution_adjustment = max(0.0, finding - cumulative)
    objective = 1.0 if not terminal and depth else 0.0
    # A lost tempo matters more when a combination takes calculation or
    # leaves the solver down material. A single finish has no such horizon.
    if not terminal or len(turns) == 1:
        checks = 0
    planning = min(1, max(0, (cumulative - 2) / 2))
    pressure = min(6, checks) * (0.25 * planning + 0.15 * min(1, sacrifice))
    return Components(
        cumulative,
        execution_adjustment,
        peak,
        preparation,
        sacrifice,
        pressure,
        objective,
        _continuation(turns, terminal),
    )


def assess(trace: dict) -> Assessment:
    """Average the evidence across reachable paths. Explain the supplied first line."""
    checks = trace["counterchecks"]
    paths = _paths(trace["root"])
    share, primary, terminal = next(paths)
    scores = [(share, _line(primary, terminal, checks))]
    for probability, turns, finish in paths:
        scores.append((probability, _line(turns, finish, checks)))
    components = Components(
        *(fsum(p * row[i] for p, row in scores) for i in range(len(Components._fields)))
    )
    # Apply the taper once to the full tree, after averaging path demands.
    components = components._replace(
        continuation=_adjustment(fsum(components[:-1]), components.continuation)
    )
    return Assessment(terminal, primary, len(scores), checks, components)
