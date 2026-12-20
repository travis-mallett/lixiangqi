"""Choice lessons. Each pair is an intact published solution tree with one differing ply."""

import itertools
from collections import Counter

from inventory import RB, THEMES, FenState, squares

from tools.xiangqi_data.puzzle_mining.attack_evidence import geometric_attack


# count, permitted lengths, timing of the choice, relationship of the two moves.
def group(count, lengths, timing="any", relation="any", theme=None):
    return count, tuple(lengths), timing, relation, theme


def append_maps(add):
    def lesson(title, copy, show, point, *groups):
        assert sum(g[0] for g in groups) == 45
        add("choice", title, copy, show=show, point=point, group=groups)

    lesson(
        "Two ways to finish",
        "A puzzle can have two correct solutions. Here one piece has two winning moves. Each arrow shows a different checkmate. Choose either one to finish.",
        6,
        6,
        group(45, [1], "last", "same"),
    )
    lesson(
        "Two pieces can help",
        "Two arrows can lead to one star. Either marked piece can land there and give mate. Later, look for two pieces that finish on different squares.",
        9,
        6,
        group(6, [1], "last", "target"),
        group(3, [1], "last", "separate"),
        group(36, [1]),
    )
    lesson(
        "The choice comes next",
        "Make the first move and wait for the reply. Now look for two ways to finish with the same piece. You only need to play one.",
        6,
        6,
        group(45, [2], "last", "same"),
    )
    lesson(
        "Which piece will finish?",
        "Sometimes two pieces can reach the same winning square. At other times they attack from different places. Compare the ways to finish.",
        6,
        6,
        group(12, [2], "last", "target"),
        group(15, [2], "last", "separate"),
        group(9, [1]),
        group(9, [2], "last"),
    )
    lesson(
        "Choose a way in",
        "When the choice comes first, try either opening and watch the reply. Both routes have the same last move in the longer puzzles. There are quick finishes here too.",
        6,
        6,
        group(15, [2], "first"),
        group(21, [3], "first"),
        group(9, [1]),
    )
    lesson(
        "Two finishes after two replies",
        "Hold the pattern in mind for one more turn. Follow the first two replies, then compare the two possible last moves.",
        6,
        3,
        group(45, [3], "last"),
    )
    lesson(
        "A decision in the middle",
        "Look for a choice on your second move. Once you choose, follow the reply to the last check. Later the choice may wait until the end.",
        6,
        3,
        group(27, [3], "middle"),
        group(18, [3], "last"),
    )
    lesson(
        "A longer approach",
        "Picture the finish from four moves away. A familiar position may leave you two different ways to give the last check.",
        3,
        3,
        group(44, [4], "last"),
        group(1, [4], "last", theme=RB),
    )
    lesson(
        "Look again after each reply",
        "The choice can come on the second or third move. If you see two promising moves, follow each to the end in your head before choosing.",
        3,
        3,
        group(21, [4], "second"),
        group(24, [4], "third"),
    )
    lesson(
        "Keep the winning idea",
        "In a longer line, two moves may do the same job. Compare the escape squares after each move. Play one complete solution.",
        3,
        3,
        group(18, [5], "last"),
        group(18, [5], "middle"),
        group(9, [4]),
    )
    lesson(
        "Find your own win",
        "The choice can appear anywhere. Look for a complete win. After you solve, try replaying the position to find the other way.",
        0,
        0,
        group(8, [1]),
        group(5, [2]),
        group(8, [3]),
        group(10, [4]),
        group(9, [5]),
        group(4, [6]),
        group(1, [6], "last", theme=RB),
    )


def split_at(solutions):
    if len(solutions) != 2:
        return None
    a, b = solutions
    if len(a) != len(b) or len(a) % 2 == 0:
        return None
    diff = [i for i, (x, y) in enumerate(zip(a, b)) if x != y]
    if len(diff) != 1 or diff[0] % 2:
        return None
    return diff[0] // 2 + 1


def ends_in_check(record, line):
    state = FenState(record["fen"])
    state.push(record["line"].split()[0])
    for move in line:
        state.push(move)
    board = state.position
    general = "K" if state.turn == "w" else "k"
    target = next(square for square, unit in board.items() if unit == general)
    return any(
        geometric_attack(board, source, target)
        for source, unit in board.items()
        if unit.isupper() != general.isupper()
    )


def pair_type(moves):
    (a, b), (c, d) = map(squares, moves)
    return "same" if a == c else "target" if b == d else "separate"


def match(p, spec):
    _, lengths, timing, relation, theme = spec
    return (
        p.n in lengths
        and (theme is None or theme in p.core)
        and (relation == "any" or relation == p.relationship)
        and {
            "any": True,
            "first": p.at == 1,
            "last": p.at == p.n,
            "middle": 1 < p.at < p.n,
            "second": p.at == 2,
            "third": p.at == 3,
        }[timing]
    )


def select_pairs(plan, candidates, rows, available, claim, put, rng):
    pool = []
    for p in candidates:
        if p.branches != 2 or not p.core or p.tactic or p.stalemate or not available(p):
            continue
        solutions = rows[p.id]["playback"]["solutions"]
        p.at = split_at(solutions)
        if not p.at or not ends_in_check(rows[p.id], solutions[1]):
            continue
        p.relationship = pair_type([s[2 * p.at - 2] for s in solutions])
        pool.append(p)
    groups = []
    for m in plan:
        if m.t != "choice":
            continue
        for index, spec in enumerate(m.group):
            eligible = [p for p in pool if match(p, spec)]
            groups.append((len(eligible) / spec[0], m.no, index, eligible, spec))
    picked = {}
    seen_topics = Counter()
    for _, number, index, eligible, spec in sorted(groups):
        selected = []
        balance = Counter()
        for _ in range(spec[0]):
            # Prefer a range of ideas over dozens of identical horse jumps.
            options = [
                (p, t)
                for p in eligible
                if available(p)
                for t in THEMES
                if t in p.core and (spec[-1] is None or spec[-1] == t)
            ]
            if not options:
                raise ValueError((number, index, spec, len(eligible), len(selected)))

            def cost(pair, balance=balance):
                p, t = pair
                return (
                    balance[t] * 5 + seen_topics[t] * 0.15 + p.load * 0.25 + p.rank,
                    p.id,
                    t,
                )

            p, t = min(options, key=cost)
            selected.append((claim(p), t))
            balance[t] += 1
            seen_topics[t] += 1
        picked[number, index] = sorted(selected, key=lambda x: (x[0].load, x[0].id))
    for m in plan:
        if m.t != "choice":
            continue
        seq = [pair for index in range(len(m.group)) for pair in picked[m.no, index]]
        if m.no == 150:
            for _ in range(10000):
                rng.shuffle(seq)
                if all(a[0].n < 5 or b[0].n < 5 for a, b in itertools.pairwise(seq)):
                    break
        for slot, (p, t) in enumerate(seq, 1):
            put(m, slot, p, t, "choice", slot)
    print("Two-solution themes", seen_topics)


DUAL_INTRO = (
    "Until now, every puzzle has had one solution. In these puzzles two moves work at one point. "
    "The arrows show alternatives. Play just one, then follow the reply if the game continues. "
    "Either complete line earns the same result."
)
# The second person is always the learner. The opponent never chooses between arrows.
FIRST = [
    "Both arrows win. Follow either one to a star. You only need to play one move.",
    "One piece, two winning squares. Pick either star to give checkmate.",
    "Try tracing both arrows before you choose. Each points to a different mate.",
    "Which landing do you like? The general has no escape after either one.",
    "Find the starting piece where the arrows meet. One jump or slide is enough.",
    "Check both stars in your head. Play just one of the two winning moves.",
]
SHARED = [
    "Two arrows, one star. Either piece can reach it and give mate.",
    "Start at the star. Trace each arrow back to a piece that can finish here.",
    "Which piece would you move? They can both give checkmate on the same square.",
    "See where the arrows meet. Either attacker can land there.",
    "Try the route in your head. Can the other piece reach the very same point?",
    "Choose a piece to send to the star. Leave its partner where it is.",
    "Now the arrows start and end in different places. Each one shows a mate.",
    "Here the two pieces finish on different squares. Pick one path to its own star.",
    "Match each piece to its arrow. Each route gives checkmate on its own.",
]
ORIGINS = [
    "The stars are gone. Look for two ways to finish with the marked piece.",
    "Imagine both possible landings. Choose one that leaves no escape.",
    "Which two points could this piece use? Play just one of them.",
    "Find one winning move, then see if you can spot the other.",
    "Consider moving in another direction. Could it give the same result?",
    "Look for two checks that leave the general nowhere to go.",
]
QUESTIONS = [
    "Can two different checks close the same escape?",
    "Where else could you finish?",
    "Could a second piece do the same job?",
    "Try the other route in your head before you play.",
    "Which escape must both solutions cover?",
    "What stays the same if you choose another move?",
    "Where does the other general want to go?",
    "Imagine the reply before choosing a route.",
]


def choice_mode(e, m):
    k = e["slot"]
    if k <= m.show:
        return "model"
    if k <= m.show + m.point:
        return "piece"
    if m.no < 150 and k - m.show - m.point in (1, 2, 3, 5, 8, 12, 17, 23):
        return "verbal"
    return "practice"


def choice_note(e, mode, j, line, choices, initial, move_text, support):
    m, i = e["map"], e["slot"]
    fork = len(choices) == 2
    last = j == len(line) - 1
    if mode == "model" and fork:
        if m == 140:
            return FIRST[i - 1]
        if m == 141:
            return SHARED[i - 1]
        a, b = squares(choices[0])
        c, d = squares(choices[1])
        route = (
            f"From {a}, choose {b} or {d}."
            if a == c
            else f"Choose the piece on {a} or {c} to reach {b}."
            if b == d
            else f"Try {a} to {b} or {c} to {d}."
        )
        effect = (
            [
                "Either move is mate.",
                "Each star marks a winning square.",
                "Can you see how both moves close the palace?",
                "Both arrows finish the puzzle.",
                "Play one of the two mates.",
                "Check the general’s exits after either move.",
            ]
            if last
            else [
                "Choose one path, then watch the reply.",
                "Both moves prepare the same finish.",
                "Follow just one arrow and keep playing.",
                "The same reply follows either move here.",
                "Compare the two positions before you decide.",
                "Both paths lead to the same next move.",
            ]
        )[(i - 1) % 6]
        return route + " " + effect
    if mode == "piece" and fork:
        same = squares(choices[0])[0] == squares(choices[1])[0]
        if last and same:
            return ORIGINS[(i - 1) % 6]
        if last:
            return [
                "Either highlighted piece can give mate. Find a square for one of them.",
                "Choose one of these two pieces. Where can it finish?",
                "Which check would you play with each marked piece?",
                "Try a route for each attacker. Play the one you prefer.",
                "Trace each attack toward the general. Both pieces have a winning move.",
                "Pick a marked piece and look for its finishing square.",
            ][(i - 1) % 6]
        if same:
            return [
                "The marked piece has two ways forward. Choose one and watch the reply.",
                "Try both routes in your head. What would you play after the reply?",
                "Find two moves with this piece that prepare the same finish.",
                "Which two moves with this piece would set up the attack?",
                "You can start this part in two ways. See what stays the same after the reply.",
                "Choose a landing for this piece. Look for the move you’ll need next.",
            ][(i - 1) % 6]
        return [
            "Either marked piece can help. Follow one route through the reply.",
            "Imagine a move for each marked piece. Choose one and keep playing.",
            "Two pieces can set up the next move. Try either one.",
        ][i % 3]
    if mode == "verbal" and initial:
        hint = (1, 2, 3, 5, 8, 12, 17, 23).index(i - support)
        if len(line) == 1:
            return [
                "How many safe steps would the general have after each check?",
                "Look for a second winning square.",
                "Could another move give mate here?",
                "Which pieces are already doing their job?",
                "Compare two ways of closing the last exit.",
                "Can you finish from a different angle?",
                "Try seeing both wins before you move.",
                "What makes the two attacks work?",
            ][hint]
        if m in (144, 146, 148, 149):
            return [
                "Which move keeps your plan alive?",
                "Can two moves prepare the same check?",
                "Look at the square your attacker will leave.",
                "What will still be guarded after the reply?",
                "Trace the checking line back toward your pieces.",
                "How early can you spot both routes?",
                "What could the defender block?",
                "Look for a second route through the palace.",
            ][hint]
        return QUESTIONS[hint]
    if mode == "piece" and initial and not fork:
        return [
            "Follow the marked piece. When will two moves work?",
            "Start with this piece and look for a choice after the reply.",
            "Where can this piece go to keep the attack going?",
            "First find the move that both routes need.",
            "Check what the marked piece can reach before you decide.",
            "Look at the general’s exits after your first move.",
        ][(i - 1) % 6]
    return move_text if mode == "model" else None
