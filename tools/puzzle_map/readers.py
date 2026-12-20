"""Export the editorial tables and a consecutive plain-text reading edition."""

import json
import sqlite3
from collections import Counter, defaultdict

from inventory import DB, OUT


def pct(x):
    return f"{x / 100:g}%"


def reading(db):
    names = {
        x["key"]: x["label"].split(" (")[0] for x in db.execute("select * from topics")
    }
    names[None] = "Open practice"
    maps = {x["number"]: x for x in db.execute("select * from maps order by number")}
    turns = {(x["no"], x["after_moves"]): x for x in db.execute("select * from turns")}

    lines = defaultdict(list)
    for x in db.execute("select no,line,feedback from endings order by no,branch"):
        lines[x["no"]].append((x["line"], x["feedback"]))
    work_total = db.execute("select sum(moves) from items").fetchone()[0]
    items = defaultdict(list)
    for x in db.execute("select * from items order by no"):
        items[x["map"]].append(x)
    with (OUT / "Curriculum.txt").open("w", encoding="utf8", newline="\n") as f:

        def line(s=""):
            print(s.rstrip(), file=f)

        line("LiXiangQi • Puzzle Map     |     Teaching edition 2.0     |     English")
        line(
            "150 maps   /   15 steps per map   /   3 puzzles per step   /   6,750 positions"
        )
        line()
        line(
            "Each heading gives the map and its teaching aim. The 16th stop is the arrival."
        )
        line(
            "Each puzzle shows its sequence number, published ID, assignment and complete solution lines."
        )
        line(
            "Read the moves in order, alternating the learner and the opponent. Setup is already done."
        )
        line(
            "S gives established-puzzle weights, P gives provisional-puzzle weights, win then loss."
        )
        line(
            "Each percentage is the share of an unweighted Glicko change, before rounding."
        )
        line(
            "Arrow means green arrow and bouncing destination star. Piece means yellow origin only."
        )
        line(
            "A missing turn note means silence and no mark. Finish text appears only after a solve."
        )
        line(
            "Role labels, themes, solutions and rating details are for the editor. Hide them during play."
        )
        line(
            "The SQLite edition carries all branches, positions, on-demand help and playback data."
        )
        line(
            "For A and B, shared instructions appear once. Two arrows are alternatives. Follow just one."
        )
        for n, m in maps.items():
            line()
            line("=" * 87)
            line(f"MAP {n:03d}    {m['title']}")
            if m["introduction"]:
                line("Idea    " + m["introduction"])
            if m["lesson"]:
                line("Aim     " + m["lesson"])
            for r in items[n]:
                if r["slot"] == 1:
                    line()
                    line(
                        f"  STEP {r['stone']:02d}  ·  "
                        + str(
                            sum(
                                s["moves"] for s in items[n] if s["stone"] == r["stone"]
                            )
                        )
                        + " learner moves"
                    )
                weights = f"S {pct(r['win_bp'])}/{pct(r['loss_bp'])}   P {pct(r['provisional_win_bp'])}/{pct(r['provisional_loss_bp'])}"
                line(
                    f"  {r['slot']}   #{r['no']:04d}   {r['puzzle_id']}   {names[r['topic']]}   {r['mode']}   {weights}"
                )
                side = "Red" if r["display_fen"].split()[1] == "w" else "Black"
                shown = set()
                for idx, (path, comment) in enumerate(lines[r["no"]]):
                    route = (
                        "  "
                        if r["solution_count"] == 1
                        else ("  A   " if idx == 0 else "  B   ")
                    )
                    line(f"      {side}{route}{path}   ·   {r['outcome']}")
                    moves = path.split()
                    for j in range(0, len(moves), 2):
                        key = (r["no"], " ".join(moves[:j]))
                        if key in shown:
                            continue
                        shown.add(key)
                        a = turns[key]
                        if not a["message"] and a["mark"] == "none":
                            continue
                        marks = json.loads(a["marks"])
                        if a["mark"] == "arrowStar":
                            mark = " + ".join(
                                f"Arrow {x['from']} → {x['to']}" for x in marks
                            )
                        elif a["mark"] == "piece":
                            mark = " + ".join(f"Piece {x['from']}" for x in marks)
                        else:
                            mark = "Words"
                        line(
                            f"      Move {j // 2 + 1}   {mark}   "
                            + (a["message"] or "")
                        )
                    if comment:
                        line("      Finish   " + comment)
        line()
        line(
            "ARRIVAL    You’ve finished the course. Try Healthy mix to keep practicing."
        )
    with (OUT / "maps.md").open("w", encoding="utf8", newline="\n") as f:

        def write(s=""):
            print(s.rstrip(), file=f)

        write("# Map and step allocation")
        write()
        write(
            f"Every map uses the same path. Steps 1–15 each have three puzzles. Arrival 16 has none. The 2,250 playable steps contain {work_total:,} decisions on the first published lines. An earlier theme returns on a fresh board. Even a reflected or color-reversed start is excluded."
        )
        write()
        write("## Time spent on each idea")
        write()
        write(
            "The focus column counts new examples in dedicated lessons. Returns include both interleaved examples and comparison maps. The choice column counts the later two-solution reviews separately. Each exercise has one teaching assignment even when the position fits several themes. The 900 unlabelled exercises on maps 120–139 have no assignment. The last two rows teach material gains."
        )
        write()
        write(
            "| Teaching order | Focus maps | Focus | Returns | Choice | Total | With arrow | Piece only |"
        )
        write("|---|---|---:|---:|---:|---:|---:|---:|")
        for t in db.execute("select * from topics order by ordinal"):
            data = [r for a in items.values() for r in a if r["topic"] == t["key"]]
            nums = sorted({r["map"] for r in data if r["purpose"] == "focus"})
            fm = sum(r["purpose"] == "focus" for r in data)
            dual = sum(r["purpose"] == "choice" for r in data)
            show = sum(r["mode"] in ("model", "opening") for r in data)
            point = sum(r["mode"] == "piece" for r in data)
            write(
                f"| {t['ordinal']}. {names[t['key']]} | {', '.join(map(str, nums))} | {fm} | {len(data) - fm - dual} | {dual} | {len(data)} | {show} | {point} |"
            )
        write()
        write("## What changes on each map")
        write()
        write(
            "In the teaching maps **new + review** gives the exact split. **Moves** counts learner turns in the new examples, or in the whole map for a comparison. **Support** gives the number of puzzles with an arrow, with piece highlights only and with words only, in that order. The rest start silently. The longest guided returns can include a short arrow sequence followed by independent moves. **Work** counts learner turns over all 45 puzzles, including review. A step is a convenient stopping place even halfway through a map."
        )
        for n, m in maps.items():
            if n in (1, 11, 25, 38, 51, 60, 76, 93, 105, 114):
                title = {
                    1: "Screens and facing generals",
                    11: "Chariots, blocks and handoffs",
                    25: "Crowded palaces and pinned defenders",
                    38: "Advisor formations and coordinated lines",
                    51: "What soldiers can do",
                    60: "Horse paths and palace corners",
                    76: "Posts, diagonals and escape squares",
                    93: "Horses working with partners",
                    105: "Stalemate, discoveries and long combinations",
                    114: "Material as a second goal",
                }[n]
                write()
                write("### " + title)
                write()
                write("| Map | Task | New + review | Moves | Support | Work |")
                write("|---:|---|---:|---:|---:|---:|")
            a = items[n]
            if n == 120:
                write()
                write("### Open practice")
                write()
                write(
                    "There are no opening tips, move marks, pattern labels or automatic explanations in this stretch. The puzzle player still handles a request for help. Each length column includes tactics. The last column gives the share of the ordinary Healthy mix win update after the site’s provisional adjustment."
                )
                write()
                write(
                    "| Map | Title | 1 | 2 | 3 | 4 | 5 | 6 | Tactics | Work | Weight |"
                )
                write("|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
            focus = [r for r in a if r["purpose"] == "focus"]
            work = sum(r["moves"] for r in a)
            if n == 140:
                write()
                write("### Two solutions, one choice")
                write()
                write(
                    "Every one of these 495 puzzles reviews a previously taught checkmate. Two equal-length solutions differ in one learner move. Both arrows appear together at that turn in each demonstration. Each destination gets one star, even when two arrows meet there. Either route earns one completion."
                )
                write()
                write(
                    "The timing column separates choices at the first move of a longer line, inside a longer line, and at the final move including one-move mates. **Support** uses the same order as above."
                )
                write()
                write(
                    "| Map | Task | First / middle / last | Themes | Support | Work |"
                )
                write("|---:|---|---:|---:|---:|---:|")
            if n >= 140:
                late = sum(r["choice_turn"] == r["moves"] for r in a)
                early = sum(r["choice_turn"] == 1 and r["moves"] > 1 for r in a)
                support = Counter(r["mode"] for r in a)
                write(
                    f"| {n} | **{m['title']}**<br>{m['lesson']} | {early} / {45 - early - late} / {late} | {len({r['topic'] for r in a})} | {support['model']} / {support['piece']} / {support['verbal']} | {work} |"
                )
            elif n >= 120:
                dist = Counter(r["moves"] for r in a)
                write(
                    f"| {n} | {m['title']} | "
                    + " | ".join(str(dist[i]) for i in range(1, 7))
                    + f" | {sum(r['objective'] == 'tactic' for r in a)} | {work} | {a[0]['retained_percent']}% |"
                )
            else:
                depth = ", ".join(
                    str(x) for x in sorted({r["moves"] for r in (focus or a)})
                )
                help = Counter(r["mode"] for r in a)
                label = names[m["focus"]] if m["focus"] else "Compare"
                write(
                    f"| {n} | **{label} · {m['title']}**<br>{m['lesson']} | {len(focus)} + {45 - len(focus)} | {depth} | {help['model'] + help['opening']} / {help['piece']} / {help['verbal']} | {work} |"
                )
        write()
        write("## Checking the pace")
        write()
        write(
            "The shortest step has three learner moves. The longest has "
            + str(db.execute("select max(solver_moves) from stones").fetchone()[0])
            + ". That difference is intentional. Hard positions take more thought, so a return to a short familiar finish can sit beside a longer new idea. A map has no timer. The [teaching edition](Curriculum.txt) gives the exact move count at the start of every step."
        )
        write()
        write("### When rare ideas return")
        write()
        write(
            "These are the actual later map numbers. A range of dates cannot be assumed because learners choose their pace."
        )
        write()
        for key in [
            "throatCuttingMate",
            "doubleChariotsThreateningAdvisor",
            "crowningMate",
            "heavenAndEarthCannons",
            "doubleToastMate",
            "doubleGhostsKnocking",
            "singleHorseCapturesKing",
            "repatriationOfBuddha",
            "moonScoopingMate",
        ]:
            nums = [
                str(n)
                for n, a in items.items()
                if any(r["topic"] == key and r["purpose"] != "focus" for r in a)
            ]
            write(
                f"- **{names[key]}** returns on "
                + ("maps " if len(nums) > 1 else "map ")
                + ", ".join(nums)
                + "."
            )


if __name__ == "__main__":
    db = sqlite3.connect(f"{DB.as_uri()}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    reading(db)
    db.close()
