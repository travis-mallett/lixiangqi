"""English text and exact current-turn annotations. All rendering happens when compiling the book."""

import json

from choices import choice_mode, choice_note
from inventory import (
    AN,
    CP,
    DC,
    DT,
    EL,
    FORK,
    HE,
    HERE,
    HI,
    IB,
    MO,
    OC,
    PC,
    RB,
    SH,
    SWAP,
    THEMES,
    WG,
    decode_position,
    squares,
)
from plan import plan

copy = json.loads((HERE / "lines.json").read_text(encoding="utf8")) | json.loads(
    (HERE / "horse-soldier.json").read_text(encoding="utf8")
)
copy[FORK] = {
    "intro": "A fork attacks two targets at once. If one target is the general, the other side has to deal with the check. Look again for the second target after the reply.",
    "cues": [
        "Look for two pieces that a single move could attack.",
        "Which target would the other player have to save first?",
        "Picture the piece you want to take after the reply.",
        "Look past the check. Which piece would still be under attack?",
        "Try to find a square from which one piece could do two jobs.",
        "Imagine the general stepping away. What else would be in reach?",
        "Make sure it is safe to take the second target.",
        "If one piece escapes, can you still win something?",
        "Look for two targets that cannot both be saved in time.",
    ],
    "questions": [
        "Which piece is loose?",
        "What else does that move attack?",
        "How many threats can you make?",
        "Which reply would you expect?",
        "What will be left behind?",
        "Can the defender save both targets?",
        "What can you take safely?",
    ],
    "finish": [
        "The double attack left a target behind.",
        "One move made two threats. You collected the gain after the reply.",
        "The second threat was the one that paid off.",
        "Follow the two attacks again. See which one the defense answered.",
    ],
}
copy[SWAP] = {
    "intro": "An exchange is a trade of pieces. Count everything you take and everything you give up. Sometimes the gain only becomes clear after the last capture.",
    "cues": [
        "Imagine both players taking a piece. Which side comes out ahead?",
        "Look at what will be left on the board after the trade.",
        "Is there a second capture after the defender takes back?",
        "Count both sides’ losses all the way to the end.",
        "A recapture can open a line to a different target.",
        "Who will guard the next target when the defender moves?",
        "Try following the captures in a different order.",
        "Make sure the other side cannot simply take the gain back.",
        "One piece may be worth giving up if you win more in return.",
    ],
    "questions": [
        "Where would the exchange end?",
        "What could you take next?",
        "Who has the last capture?",
        "Which trade helps you most?",
        "What changes hands?",
        "Can you improve the order?",
        "What will be left unguarded?",
    ],
    "finish": [
        "Look back at the trade. Count the pieces each side gave up.",
        "The gain comes from the whole exchange. Check the last capture again.",
        "Compare the two sides before and after the trade.",
        "You followed the captures all the way through to a gain.",
    ],
}
assert set(copy) == set(THEMES + [FORK, SWAP])
piece_names = {
    "R": "chariot",
    "N": "horse",
    "K": "general",
    "P": "soldier",
    "C": "cannon",
    "A": "advisor",
    "B": "elephant",
}

# The order of attention in the first two maps is itself part of the lesson.
opening = {
    1: "Line up your cannons with the enemy general. Move the cannon along the arrow to the star.",
    2: "One cannon is already in line. Slide its partner behind it to give checkmate.",
    3: "Now you’re playing Black. Use the cannon nearer the general as your screen.",
    4: "Follow the arrow. Can you see which cannon will give check from farther away?",
    5: "The star marks a square behind your other cannon. Try the move and count the screens.",
    6: "Set the two cannons on the same line. The one in front helps the one behind.",
    7: "This time you choose the landing square. Look along the line through the other cannon and the general.",
    8: "Move the marked cannon. Leave just one cannon between it and the general.",
    9: "How far does the marked cannon need to travel?",
    10: "Trace a line back from the general through your other cannon.",
    11: "The nearer cannon is ready. Where should its partner go?",
    12: "Find a check for the marked cannon. Count the pieces in the way.",
    13: "Your turn to choose both the cannon and its destination.",
    14: "Can you make one cannon the screen for the other?",
    16: "Look from the general toward your side of the board. Which cannon is in place?",
    18: "Picture the line before you move.",
    19: "Now the far cannon is ready first. Can you put a screen in front of it?",
    20: "Try moving a cannon into the gap between its partner and the general.",
    21: "Which cannon can give check without moving?",
    23: "The back cannon needs exactly one screen.",
    26: "Look for the empty space that would connect the pair.",
    29: "Check the whole line. Is there an extra piece in the way?",
    33: "What would stop the general from stepping aside?",
    37: "Turn the idea sideways. Look along the general’s row.",
    38: "The screen works across the board too.",
    41: "Which line brings all three pieces together?",
    46: "Plan two moves with one cannon. This first stop sets up the check.",
    47: "The cannon needs a turning point. Follow the arrow and wait for the reply.",
    48: "You can start without giving check. Move to the star and keep this cannon in mind.",
    49: "Take the first leg of the trip. The cannon will change direction next.",
    50: "Set up the line on this move. The check comes on your next turn.",
    51: "Move the cannon to the star. Look for its next stop before the reply.",
    52: "No star this time. Find a place from which the marked cannon can finish on its next move.",
    53: "Where can this cannon change direction?",
    54: "Plan the last check first. How could this cannon get there in two moves?",
    55: "Picture two straight trips with a turn between them.",
    56: "Try a quiet move with this cannon. What could it do next?",
    57: "Pick a first stop that leaves a clear second trip.",
    58: "Choose a cannon. Find both stops before playing the first move.",
    60: "Where will the cannon need to turn?",
    63: "A quiet start can lead to a check the other side cannot stop.",
    67: "Imagine the final line. Which cannon needs two moves?",
    72: "Will the traveling cannon give check or provide the screen?",
    78: "Try working back from the general.",
    85: "See the turn before you move.",
}

opening_second = [
    "Now move that same cannon onto the general’s line. It gives check over its partner.",
    "Turn the corner with the same cannon. Put it between your partner cannon and the general.",
    "This cannon can be the screen. Slide it into place to finish.",
    "Now bring that cannon behind the other one. One screen, one check.",
    "Your first stop opened the route. Use the same cannon to complete the line.",
    "Follow the second arrow. Which cannon gives check now?",
    "Stay with this cannon. Where does the line come together?",
    "What changed after the reply? Finish with the marked cannon.",
    "Look along the line through the general again.",
    "One more move with the same piece. Count the screens.",
    "Which landing square leaves exactly one cannon in the way?",
    "Find the checkmate with this cannon.",
]

# Individually annotated examples for longer combinations.
worked = {
    "QYlSm": [
        "Check from e10. The general has only one way out, leaving the back row open.",
        "Slide the cannon behind the general. Now the general itself is the screen in front of the defending chariot.",
        "The chariot left the file. Bring yours to e5, level with a square the defender can reach.",
        "Take the defending chariot on c5. Your general now watches the open e-file.",
        "Give the last check on d5. A step to e9 would bring the generals face to face.",
    ],
    "cEYQu": [
        "Advance the soldier to f3. Its first check sends the general back one step.",
        "Give check again on f2. Watch the general return to its starting point.",
        "One more step to f1. The soldier now checks sideways.",
    ],
    "Kjekp": [
        "Advance to f3 and follow the general.",
        "Stay on the same file for the second check. The general has to step across.",
        "Now turn sideways. Take the advisor on e2 to give the last check.",
    ],
    "GHoFG": [
        "Use your general to take the soldier. The horse at the far end leaves the other general with no legal move."
    ],
    "c2gCF": [
        "Take the horse with your general. Check every black piece. None can move, even though the general is safe."
    ],
    "iyPkO": [opening[1]],
}
first_map = {t: next(m.no for m in plan if m.t == t) for t in copy}


def type_of(e, p, m):
    if e["kind"] == "choice":
        return choice_mode(e, m)
    if e["kind"] == "mix":
        return "open"
    if e["kind"] != "focus":
        if e["t"] in (MO, RB) and p.n >= 8:
            return "opening"
        if e["t"] in (MO, RB) or (e["t"] == SH and p.n == 6):
            return "piece"
        return "recall"
    i = e["index"]
    if e.get("rise") == 0:
        return "model"
    if e.get("rise") == 1:
        return "piece"
    if i <= m.show:
        return "model"
    if i <= m.show + m.point:
        return "piece"
    if m.no <= 2:
        return "verbal" if e["no"] in opening else "practice"
    if m.show + m.point == 0:
        return "practice"
    k = i - m.show - m.point
    return "verbal" if k in (1, 2, 3, 5, 8, 12, 17, 23) else "practice"


def cue(e, p, mode, m):
    if e["no"] <= 90 and e["kind"] == "focus":
        return opening.get(e["no"])
    if e["kind"] != "focus":
        if mode == "opening":
            return "Follow the arrows through the opening. You’ll finish the last three moves on your own."
        if mode == "piece":
            return {
                SH: "Use each marked piece to leave the other side without a legal move.",
                RB: "Watch for the moment when a soldier can take over the attack.",
                MO: "Follow the marked pieces. Look for the cannon’s chance to get behind the general.",
            }[e["t"]]
        return None
    i = e["index"]
    if mode not in ("model", "piece", "verbal"):
        return None
    if e.get("rise") == 1:
        return [
            "Find the first stop for the marked piece. Plan for one more reply.",
            "This time you pick the landing square. Look ahead to the next turn.",
            "Follow the piece marks. Picture the final move before you start.",
        ][(m.no + p.n) % 3]
    bank = copy[e["t"]]
    if mode == "model":
        return None
    if mode == "piece":
        return bank["questions"][(m.no + i - m.show - 1) % 7]
    k = i - m.show - m.point
    if k <= 3:
        return bank["cues"][(m.no + 2 * (m.show + k)) % 9]
    j = {5: 0, 8: 1, 12: 2, 17: 3, 23: 4}[k]
    if m.point + j < 7:
        return bank["questions"][(m.no + m.point + j) % 7]
    return bank["cues"][(m.no + 2 * (m.show + 4 + j)) % 9]


def action(e, p, payload, path, line, j, states, mode):
    """One accepted continuation per prefix, matching the clients' first matching line."""
    move = line[j]
    start, end = squares(move)
    before = decode_position(states[j]["fen"])
    name = piece_names[before[start].upper()]
    victim = piece_names.get(before.get(end, "").upper())
    after = states[j + 1]
    last = j == len(line) - 1
    same = j >= 2 and squares(line[j - 2])[1] == start
    forced = len(after["legalMoves"]) == 1 and not last
    n = e["no"]
    given = mode == "model" or (mode == "opening" and j // 2 < p.n - 3)
    point = mode == "piece"
    if victim:
        rescue = f"Use the {name} on {start} to take the {victim} on {end}."
    else:
        rescue = f"Move the {name} from {start} to {end}."
    message = None
    if given:
        if (
            p.id in worked
            and path == payload["puzzle"]["solution"][:j]
            and move == payload["puzzle"]["solution"][j]
        ):
            message = worked[p.id][j // 2]
        elif n <= 45:
            message = opening[n]
        elif n <= 90:
            message = opening[n] if j == 0 else opening_second[n - 46]
        elif e["map"] == 4:
            message = (
                [
                    f"Move the chariot to {end}. Only one move can stop the check.",
                    f"Give check from {end}. Watch the defender on {squares(line[1])[0]}.",
                    f"Bring the chariot to {end}. Can you see the only block?",
                    f"Check from {end}. Look for the one piece that can get in the way.",
                    f"Slide the chariot from {start} to {end}. A block is the only answer.",
                    f"Play the chariot to {end}. See which square the defender must reach.",
                ][e["index"] - 1]
                if j == 0
                else f"Take the {victim} on {end} with that same chariot. The general has no escape."
            )
        elif e["t"] == WG and last and after["check"]:
            own = next(
                x for x, q in before.items() if q == ("K" if p.side == "w" else "k")
            )
            file = end[0] if name == "general" else own[0]
            message = (
                f"{rescue} Your general keeps the other general off the {file}-file."
            )
        elif e["t"] == DC and last and p.job == "uncover":
            message = f"{rescue} Moving off the line lets the two cannons give check."
        else:
            message = demonstrate(
                e, p, line, j, states, start, end, name, victim, same, forced, rescue
            )
    elif point:
        if 46 <= n <= 57 and j == 2:
            message = opening_second[n - 46]
        elif j and e["map"] == 4:
            message = (
                "The defense has blocked the check. Where can this same chariot finish?"
            )
        elif j and p.n >= 3 and j == 2 and same:
            message = "Use the same piece again. What changed after the reply?"
        elif j and p.n >= 4 and j == 2 and not same:
            message = "Now it’s a different piece’s turn. Look at the new position."
    if not j and e["kind"] != "choice":
        prompt = cue(e, p, mode, plan[e["map"] - 1])
        if not message:
            message = prompt
        if mode == "opening":
            message = prompt + " " + message
    alternatives = list(
        dict.fromkeys(
            branch[j]
            for branch in payload["puzzle"]["playback"]["solutions"]
            if branch[:j] == path
        )
    )
    m = plan[e["map"] - 1]
    if e["kind"] == "choice":
        message = choice_note(
            e, mode, j, line, alternatives, j == 0, message, m.show + m.point
        )
        if len(alternatives) == 2:
            (a, b), (c, d) = map(squares, alternatives)
            rescue = f"Choose one move. Go from {a} to {b}, or from {c} to {d}."
    arrows = [
        {"from": squares(mv)[0], "to": squares(mv)[1], "brush": "green"}
        for mv in alternatives
    ]
    stars = list(dict.fromkeys(x["to"] for x in arrows))
    origins = list(dict.fromkeys(x["from"] for x in arrows))
    pieces = [{"from": source, "brush": "yellow"} for source in origins]
    return {
        "after": path,
        "mark": "arrowStar" if given else "piece" if point else "none",
        "marks": arrows if given else pieces if point else [],
        "stars": stars if given else [],
        "text": message,
        "help": {"marks": arrows, "stars": stars, "text": rescue},
    }


def close_text(e, p, line, states, mode):
    if mode == "open" or e["map"] == 150:
        return None
    final = states[-1]
    t = e["t"]
    ix = e["index"]
    # Revisit the teaching point after a retrieval on a new board. Then let the
    # board speak for itself, including throughout open practice.
    if mode in ("practice", "recall") and e["no"] % 7 != 0:
        return None
    if mode in ("piece", "verbal") and ix % 3 != 0:
        return None
    if final.get("termination") == "stalemate":
        return "The general is safe from check, but the other side has no legal move. Stalemate wins in xiangqi."
    pos = decode_position(final["fen"])
    enemy = "k" if p.side == "w" else "K"
    king = next(k for k, v in pos.items() if v == enemy)
    own = lambda square: pos[square].isupper() == (p.side == "w")
    if t == DC:
        a, b = sorted(
            [s for s in pos if own(s) and pos[s].lower() == "c"],
            key=lambda x: (
                abs(ord(king[0]) - ord(x[0])) + abs(int(x[1:]) - int(king[1:]))
            ),
        )
        return [
            f"The cannon on {b} checks over the one on {a}. The general on {king} has no escape.",
            f"Look from {king} toward {b}. The cannon on {a} is the only screen.",
            f"From {b} to {king}, one piece is in the way. That’s exactly what the checking cannon needs.",
            f"The cannon at {a} stands between the general and your cannon at {b}. Mate!",
            f"Your pair lines up with the general on {king}. The farther cannon gives check from {b}.",
        ][e["no"] % 5]
    if t == WG:
        k = next(s for s in pos if pos[s] == enemy.swapcase())
        exit_square = k[0] + king[1:]
        return f"A step to {exit_square} would put the general on {king} face to face with yours on {k}."
    if t == OC:
        opposite = {"f": "d", "d": "f"}[king[0]] + {
            "10": "8",
            "8": "10",
            "1": "3",
            "3": "1",
        }[king[1:]]
        assert pos[opposite].upper() == "N" and own(opposite)
        return f"Look across the palace from {king} to the horse at {opposite}. Which escape does it guard?"
    if t == CP:
        center = "e9" if p.side == "w" else "e2"
        assert pos[center].upper() == "P" and own(center)
        return f"The soldier on {center} takes away an escape from {king}. It can help without giving check."
    if t == DT:
        return f"Three captures on {squares(line[-1])[1]}. Each cannon got a turn, and the second one gave mate."
    if t == RB:
        return f"Trace the last three checks. One soldier drove the general home to {king}."
    if t in (FORK, SWAP):
        square = squares(line[-1])[1]
        victim = decode_position(states[-2]["fen"]).get(square)
        if victim:
            target = piece_names[victim.upper()]
            if t == FORK:
                return f"The other side answered one threat. You took the {target} on {square}."
            return f"The exchange ends with the {target} on {square}. Count what each side gave up."
    return copy[t]["finish"][(e["map"] + ix + e["slot"] // 3) % 4]


def policy(e, p, m, mode):
    # Hundredths of a percent of the normal unweighted Glicko update.
    base = "mix" if mode == "open" else "tactic" if p.tactic else "kill"
    if mode in ("model", "opening"):
        scale = 0
    elif mode == "piece":
        scale = 15
    elif mode == "verbal":
        scale = 35
    elif mode == "practice" and e["kind"] == "choice":
        scale = 50 if m.no <= 144 else 75 if m.no < 150 else 100
    elif mode == "practice":
        narrow = m.no <= 4 or all(len(lengths) == 1 for _, lengths, _ in m.parts)
        scale = 50 if narrow else 75
    elif mode == "recall":
        scale = 100
    else:
        scale = m.group[2]
    win, loss, pro_win, pro_loss = {
        "mix": (100, 100, 80, 30),
        "tactic": (20, 70, 10, 10),
        "kill": (10, 40, 10, 10),
    }[base]
    return {
        "baseline": base,
        "percent": scale,
        "winBP": scale * win,
        "lossBP": 100 * loss if scale else 0,
        "provisionalWinBP": scale * pro_win,
        "provisionalLossBP": 100 * pro_loss if scale else 0,
    }


def demonstrate(e, p, line, j, states, start, end, name, victim, same, forced, rescue):
    """Use the actual checker, horse leg, screen and reply on this branch."""
    from tools.xiangqi_data.puzzle_mining.attack_evidence import geometric_attack

    after = states[j + 1]
    final = j + 1 == len(line)
    board = decode_position(after["fen"])
    red = p.side == "w"
    king = next(k for k, q in board.items() if q == ("k" if red else "K"))
    checkers = [
        s
        for s, x in board.items()
        if x.isupper() == red and geometric_attack(board, s, king)
    ]
    assert bool(checkers) == after["check"], (e["no"], line)
    shift = (e["index"] + j // 2 - 1) % 6
    if victim:
        quick = f"Take the {victim} on {end}."
    elif name == "horse":
        quick = f"Jump to {end}."
    elif same:
        quick = f"Keep going with the {name}. Move to {end}."
    elif name == "soldier":
        quick = f"Step to {end}."
    else:
        quick = f"Bring the {name} to {end}."
    if not final:
        origin, target = squares(line[j + 1])
        defender = piece_names[board[origin].upper()]
        if forced:
            return (
                quick
                + " "
                + [
                    f"Only the {defender} on {origin} can answer.",
                    f"There’s just one reply. Watch {origin}.",
                    f"The {defender} must go to {target}.",
                    "Can you see the only legal reply?",
                    f"Follow the {defender} on {origin}. It has to move.",
                    f"The other side has just one move, from {origin} to {target}.",
                ][shift]
            )
        if after["check"]:
            return (
                quick
                + " "
                + [
                    f"Watch how the {defender} on {origin} answers the check.",
                    f"Here the {defender} will answer on {target}.",
                    f"Which squares beside {king} are safe now?",
                    f"Look for a reply to the check on {king}.",
                    f"Check. See what the {defender} can do from {origin}.",
                    f"After this check, watch the reply on {target}.",
                ][shift]
            )
        if p.tactic:
            return quick + " Compare what is attacked before and after the reply."
        if e["t"] == SH:
            return quick + " Count the pieces that can still move."
        return (
            quick
            + " "
            + [
                "This move prepares the next part of the attack without giving check.",
                f"Now look at the squares beside the general on {king}.",
                f"Watch the {defender} on {origin} before planning the next move.",
                f"The next move in this line is a reply on {target}.",
                f"Look at the square the {name} left behind.",
                f"See what the {name} can reach from its new square.",
            ][shift]
        )
    if p.tactic:
        return rescue + " Compare what each side has left."
    if not after["check"]:
        return quick + " That leaves the other side with no move at all."
    if name == "horse":
        x1, y1, x2, y2 = ord(start[0]), int(start[1:]), ord(end[0]), int(end[1:])
        leg = chr(x1 + (x2 - x1) // 2 if abs(x2 - x1) == 2 else x1) + str(
            y1 + (y2 - y1) // 2 if abs(y2 - y1) == 2 else y1
        )
        assert leg not in board
        return [
            f"Jump from {start} to {end}. The first step through {leg} is clear.",
            f"Look at {leg}. With that step free, your horse can reach {end}.",
            f"Move your horse to {end}. Trace the straight step to {leg} first.",
            f"From {start}, go by way of {leg} to land on {end}.",
            f"The path through {leg} is open. Jump to {end} for mate.",
            f"Follow the arrow to {end}. What would a piece on {leg} have stopped?",
        ][shift]
    if len(checkers) > 1:
        return (
            quick
            + " "
            + [
                f"Checks from {checkers[0]} and {checkers[1]} leave no escape.",
                f"Trace the two checks back from {king}.",
                f"Count the checks. Two pieces now attack the general on {king}.",
                f"Both checks matter. Try to stop the attack from {checkers[1]}.",
                f"Two attacks reach {king}. Could one piece block them both?",
                f"See how the check from {checkers[0]} works with the other from {checkers[1]}.",
            ][shift]
        )
    checker = checkers[0]
    if checker != end:
        other = piece_names[board[checker].upper()]
        return (
            quick
            + " "
            + [
                f"The {other} on {checker} now gives check.",
                f"Look at the {other} on {checker}. It can now give check.",
                f"The check comes from {checker}. What did the {name} open up?",
                f"Now trace the attack from {checker} to {king}.",
                f"The {other} on {checker} gives check without moving.",
                f"Notice where the {name} started. Now the {other} at {checker} can attack.",
            ][shift]
        )
    if name == "cannon":
        screens = [
            k
            for k in board
            if (
                king[0] == end[0] == k[0]
                and min(int(king[1:]), int(end[1:]))
                < int(k[1:])
                < max(int(king[1:]), int(end[1:]))
            )
            or (
                king[1:] == end[1:] == k[1:]
                and min(king[0], end[0]) < k[0] < max(king[0], end[0])
            )
        ]
        assert len(screens) == 1
        s = screens[0]
        return (
            quick
            + " "
            + [
                f"Your cannon checks over the {piece_names[board[s].upper()]} on {s}.",
                f"Between {end} and {king}, only {s} is occupied.",
                f"The piece at {s} makes the perfect screen.",
            ][shift % 3]
        )
    if e["t"] == HE:
        return (
            quick
            + " "
            + [
                "Look at both cannon lines before testing the general’s escape.",
                "The back row and center file meet at the general.",
                "Check what each cannon holds in place.",
                "Try to answer that close check with a palace defender.",
                "Trace the two lines through the general’s home point.",
                "What would happen if a defender left a cannon line?",
            ][shift]
        )
    if e["t"] == IB:
        return (
            quick
            + " "
            + [
                "The middle file holds the defenders in place.",
                "Trace the cannon’s line before the general tries to escape.",
                "The chariot checks. Look for the two pieces in front of the cannon.",
                "Which defender would have to leave the central file to help?",
                "A defender leaving the file could expose the general to the cannon.",
                "Can the palace defenders move without giving the cannon a screen?",
            ][shift]
        )
    if e["t"] in (AN, HI, EL, PC, OC):
        return (
            quick
            + " "
            + [
                "Trace the horse’s reach into the palace.",
                f"Which square near {king} does the horse help cover?",
                "The horse helps from its post. Check the first step of its attack.",
                "Look for a path the horse has left open for itself.",
                f"See how the check from {end} works with the horse.",
                "Imagine the same position without the horse. What changes?",
            ][shift]
        )
    if same and victim:
        return f"Use the same {name} to take the {victim} on {end} for mate."
    return (
        quick
        + " "
        + [
            f"That puts {king} in check with no escape.",
            f"Trace the checking line from {end} to {king}.",
            f"Now look for a safe step from {king}.",
            f"Check the squares beside the general on {king}.",
            "Look at what stops a capture or a block.",
            "See why the general cannot step away.",
        ][shift]
    )
