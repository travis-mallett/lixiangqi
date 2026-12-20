"""Resolve editorial constraints into a reproducible, finite route. No client sampling."""

import itertools
import json
import random
from collections import Counter, defaultdict, deque

from choices import select_pairs
from inventory import (
    CP,
    CR,
    DA,
    DC,
    DG,
    DR,
    DT,
    FORK,
    HE,
    MO,
    RB,
    SA,
    SH,
    SWAP,
    TC,
    TH,
    THEMES,
    WG,
    WORK,
    candidates,
    decode_position,
    read_inventory,
    squares,
)
from plan import plan

from tools.xiangqi_data.puzzle_mining.position import encode_position

R = random.Random(241214)
all_candidates = candidates()
puzzles = [p for p in all_candidates if p.branches == 1]
rows = read_inventory()
by = defaultdict(list)
seen = set()
games = set()
board = set()
first = {}
for m in plan:
    first.setdefault(m.t, m.no)


def normalized(root):
    # Compare under horizontal reflection and side reversal as well as raw FEN.
    pos = decode_position(root)
    if root.endswith(" b"):
        pos = {k[0] + str(11 - int(k[1:])): v.swapcase() for k, v in pos.items()}
    mirror = {chr(202 - ord(k[0])) + k[1:]: v for k, v in pos.items()}
    return min(encode_position(pos), encode_position(mirror))


for p in all_candidates:
    p.key = normalized(p.root)
    p.rank = R.random()
    p.core = set(p.tags) & set(THEMES)
    p.strict = False
    if p.n == 2 and p.same:
        pos = decode_position(p.root)
        p.strict = all(
            len(l) == 3
            and squares(l[0])[1] == squares(l[2])[0]
            and pos[squares(l[0])[0]].upper() == p.pieces[0]
            for l in rows[p.id]["playback"]["solutions"]
        )
    if p.branches != 1:
        continue
    for t in p.tags:
        if t in first and p.stalemate == (t == SH) and p.tactic == (t in (FORK, SWAP)):
            by[t].append(p)


def available(p):
    return p.key not in board and p.game not in games


def claim(p):
    assert available(p) and p.id not in seen
    board.add(p.key)
    seen.add(p.id)
    games.add(p.game)
    return p


# Assign scarce pools first. Protect the easiest initial exemplars in overlapping groups.
demands = []
chosen = {}
for m in plan:
    for ix, (number, lengths, test) in enumerate(m.parts):
        pool = [p for p in by[m.t] if p.n in lengths and test(p)]
        demands.append((len(pool) / number, m.no, ix, pool, number))
for ratio, no, ix, pool, number in sorted(demands):
    m = plan[no - 1]

    def focus_rank(p, no=no):
        future = sum(1 for t in p.core if first[t] > no)
        return (
            p.n,
            p.checks[0] if no == 2 else 0,
            6 * future + 3 * len(p.core) + p.load + 2 * p.rank,
            p.id,
        )

    selected = []
    for p in sorted(pool, key=focus_rank):
        if available(p):
            selected.append(claim(p))
            if len(selected) == number:
                break
    if len(selected) != number:
        raise ValueError((no, m.title, ix, number, len(selected), len(pool)))
    selected.sort(key=lambda p: (p.n, p.load, p.id))
    chosen[no, ix] = selected
print("Main blocks", len(seen))

# The route revisits a map's skill at increasing distances in maps. A new position always
# teaches the earlier pattern, not necessarily its earlier restricted subcase.
exposures = defaultdict(list)
mastered = defaultdict(int)
reviewed = Counter()
used_in_map = Counter()
last_used = {}
recent = deque(maxlen=3)
progress = {}


def pick_review(m, slot):
    depth = (
        m.group[1]
        if m.t == "recall"
        else (
            1
            if m.no <= 4
            else 2
            if m.no < 19
            else 3
            if m.no < 38
            else 4
            if m.no < 55
            else 5
        )
    )
    group = m.group[0] if m.t == "recall" else None

    def priority(t):
        intervals = [m.no - i for i in exposures[t]]
        # Reward the first returns, then age, and avoid over-representing the larger pools.
        due = max(
            [0]
            + [
                w
                for d, w in ((1, 9), (3, 7), (7, 6), (15, 5), (30, 4), (60, 3))
                if d in intervals
            ]
        )
        return (
            8 * (t in recent)
            + used_in_map[t] * 2.2
            - due * 0.45
            - min(12, m.no - last_used[t]) * 0.65
            + reviewed[t] / (1 + len(exposures[t])) * 0.07
            + R.random() * 0.7
        )

    valid = [
        t
        for t in exposures
        if (t != m.t or m.no == 2) and (group is None or t in group)
    ]
    for t in sorted(valid, key=priority):
        d = min(depth, mastered[t])
        if t == SH and m.no > 105:
            d = 5
        if t == DG and m.no >= 59:
            d = 5
        # Follow an independent recall with a lighter example when possible.
        target = (
            1
            if slot % 3 == 1
            else (min(2, d) if slot % 3 == 2 else R.randint(max(1, d - 1), d))
        )
        if m.no < 11:
            target = 1 if slot % 3 != 0 else d
        pool = by[t]
        if t not in progress:
            progress[t] = defaultdict(deque)
            for p in sorted(
                pool, key=lambda p: (p.load + 5 * len(p.core) + 4 * p.rank, p.id)
            ):
                if available(p):
                    progress[t][p.n].append(p)
        for n in sorted(range(1, d + 1), key=lambda n: abs(n - target)):
            q = progress[t][n]
            while q and not available(q[0]):
                q.popleft()
            if not q:
                continue
            if m.no < 19:

                def taught(p, t=t, n=n):
                    if t == DC:
                        if n == 1:
                            return p.job != "uncover" or m.no > 17
                        if p.pieces == "CC":
                            return p.strict or (m.no > 7 and not p.same)
                        return (m.no > 9 and p.pieces == "RC") or (
                            m.no > 17 and p.pieces == "NC"
                        )
                    if t == WG:
                        if n == 1:
                            return p.pieces == "R" or (m.no > 6 and p.pieces in "CN")
                        return p.block or (
                            m.no > 8
                            and p.pieces in ("RR", "NN", "PN", "NR", "RN", "CR")
                        )
                    if t == DR:
                        return (
                            p.pieces == "R"
                            or p.block
                            or (m.no > 14 and p.pieces == "RR")
                        )
                    return True

                safe = next((p for p in q if available(p) and taught(p)), None)
                if not safe:
                    continue
                q.remove(safe)
                p = safe
            else:
                p = q.popleft()
            last_used[t] = m.no
            reviewed[t] += 1
            used_in_map[t] += 1
            recent.append(t)
            return claim(p), t
    raise RuntimeError((m.no, slot, valid, mastered))


def focus_slots(count, show, point):
    if not count:
        return set()
    if count <= 6:
        return set(
            {
                1: [1],
                2: [1, 7],
                3: [1, 2, 10],
                4: [1, 2, 7, 16],
                5: [1, 2, 3, 8, 17],
                6: [1, 2, 3, 7, 13, 22],
            }[count]
        )
    # Start with uninterrupted practice. In a short cameo, space the independent
    # examples across the rest of the map instead of exhausting them together.
    opening = (
        min(count - 2, max(6, show + point + 3))
        if count < 24
        else max(12, show + point)
    )
    opening = max(2, opening)
    result = set(range(1, opening + 1))
    left = count - opening
    for i in range(1, left + 1):
        result.add(opening + round((45 - opening) * i / left))
    assert len(result) == count
    return result


route = []


def put(m, slot, p, t, kind, index=0):
    route.append(
        {
            "no": len(route) + 1,
            "map": m.no,
            "slot": slot,
            "id": p.id,
            "t": t,
            "kind": kind,
            "index": index,
        }
    )


# Protect spaced returns for ideas with a short supply of uncomplicated examples.
# Each item is a real extra problem, never a repeated ID or a clipped solve.
reserves = {
    TC: [(25, 2), (27, 2), (30, 2), (39, 2), (46, 2), (59, 3), (79, 3), (111, 4)],
    DA: [(40, 4), (46, 4), (55, 5), (70, 5), (92, 5), (111, 5)],
    CR: [
        (44, 3),
        (46, 3),
        (50, 4),
        (56, 4),
        (59, 4),
        (72, 4),
        (83, 4),
        (92, 4),
        (104, 4),
        (111, 4),
    ],
    HE: [(45, 3), (46, 4), (50, 4), (59, 4), (76, 4), (92, 4), (104, 4), (113, 4)],
    DT: [(46, 2), (55, 2), (72, 2), (96, 2), (113, 2)],
    SA: [(50, 3), (58, 4), (68, 4), (76, 4), (90, 4), (104, 4), (113, 4)],
    DG: [(56, 4), (59, 5), (64, 5), (74, 5), (91, 5), (103, 5), (111, 5)],
    SH: [(106, 5), (109, 5), (109, 6), (113, 6), (119, 6)],
    TH: [(59, 4), (66, 4), (76, 4), (81, 4), (92, 5), (104, 5), (111, 5), (111, 5)],
    CP: [
        (59, 3),
        (66, 3),
        (76, 3),
        (92, 3),
        (104, 4),
        (110, 4),
        (111, 4),
        (111, 4),
        (111, 4),
        (115, 4),
    ],
    WG: [(59, 2), (75, 2), (92, 2), (104, 3), (109, 3), (111, 3), (113, 3), (119, 3)],
}
# Each rare example is a full published solve. Keep the hardest one for a return.
delayed = {}
for t, when in [(RB, (115, 23)), (MO, (113, 28))]:
    delayed[when] = chosen[first[t], 0].pop(), t
for t, windows in reserves.items():
    for num, limit in windows:
        slot = next(
            x
            for x in [19, 31, 40, 16, 26, 35, 22, 43, 13, 29, 38, 24]
            if (num, x) not in delayed
        )
        pool = [p for p in by[t] if p.n <= limit and available(p)]
        if pool:
            delayed[num, slot] = (
                claim(min(pool, key=lambda p: (p.n, p.load, p.rank))),
                t,
            )
for m in plan:
    if m.t in ("mix", "choice"):
        break
    used_in_map.clear()
    focus = [p for ix in range(len(m.parts)) for p in chosen[m.no, ix]]
    slots = focus_slots(len(focus), m.show, m.point)
    for map_no, slot in delayed:
        if map_no == m.no and slot in slots:
            slots.remove(slot)
            slots.add(
                next(
                    n
                    for n in sorted(range(13, 46), key=lambda n: abs(n - slot))
                    if n not in slots and (map_no, n) not in delayed
                )
            )
    i = 0
    for slot in range(1, 46):
        if slot in slots:
            p = focus[i]
            i += 1
            put(m, slot, p, m.t, "focus", i)
        else:
            p, t = delayed.get((m.no, slot)) or pick_review(m, slot)
            put(m, slot, p, t, "contrast" if m.t == "recall" else "return")
    if focus:
        exposures[m.t].append(m.no)
        last_used[m.t] = m.no
        mastered[m.t] = max(mastered[m.t], max(p.n for p in focus))
print("After returns", len(seen), reviewed)
# Transfer first widens to unlabelled core examples, then opens to all active
# classification families. Choose without replacement and keep a mix of lengths.
for m in plan:
    if m.t != "mix":
        continue
    lengths, ntactics, weight = m.group
    selected = []
    targets = [2, 3, 2, 3, 2][:ntactics]
    for n, num in enumerate(lengths, 1):
        for tactic, k in [(True, targets.count(n)), (False, num - targets.count(n))]:
            if not k:
                continue
            options = [
                p
                for p in puzzles
                if available(p)
                and p.n == n
                and p.tactic == tactic
                and (weight >= 55 or p.core or tactic)
                and (weight >= 45 or not tactic or FORK in p.tags or SWAP in p.tags)
            ]
            # Gradually reduce structural preference. No theme or piece selection in the last five maps.
            options.sort(key=lambda p: p.rank + (100 - weight) * p.load / 1600)
            for p in options:
                if not available(p):
                    continue
                selected.append(claim(p))
                k -= 1
                if k == 0:
                    break
            assert k == 0, (m.no, n, k)
    for attempt in range(10000):
        R.shuffle(selected)
        if not any(
            a.n >= 5 and b.n >= 5 or a.tactic and b.tactic
            for a, b in itertools.pairwise(selected)
        ):
            break
    for slot, p in enumerate(selected, 1):
        put(m, slot, p, "mix", "mix")
select_pairs(plan, all_candidates, rows, available, claim, put, R)
assert len(route) == len(seen) == len(plan) * 45 == len(games) == len(board)
print("Final", len(route))
(WORK / "chosen.json").write_text(json.dumps(route, indent=1))
