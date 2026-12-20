"""Audit the finished database, using the publication rather than authoring decisions as the source."""

import json
import sqlite3
from collections import Counter, defaultdict

from inventory import (
    DB,
    DC,
    DIGEST,
    FORK,
    INVENTORY,
    OUT,
    SID,
    SWAP,
    THEMES,
    WG,
    WORK,
    FenState,
    boardkey,
    decode_position,
    read_inventory,
    squares,
)

database = DB
db = sqlite3.connect(database.as_uri() + "?mode=ro", uri=True)
db.row_factory = sqlite3.Row
assert db.execute("pragma integrity_check").fetchone()[0] == "ok"
assert not list(db.execute("pragma foreign_key_check"))
assert db.execute("pragma user_version").fetchone()[0] == 2
source = read_inventory()
revisions = json.loads(INVENTORY.read_bytes())["publication"]["revisions"]
meta = dict(db.execute("select key,value from metadata"))
assert meta["version"] == "2.0.0" and meta["maps"] == "150" and meta["items"] == "6750"
assert meta["snapshot"] == SID and meta["inventorySHA256"] == DIGEST
assert db.execute("select count(*) from maps").fetchone()[0] == 150
assert db.execute("select count(*) from stones").fetchone()[0] == 2250
assert not list(
    db.execute(
        "select map from stones group by map having count(*)!=15 or sum(puzzles)!=45 or min(puzzles)!=3 or max(puzzles)!=3"
    )
)
seen, games, roots = set(), set(), set()
first_prompts = set()
total = Counter()
focus = defaultdict(set)
statuses = Counter()
outcomes = Counter()
last_n = 0
text = (OUT / "Curriculum.txt").read_text(encoding="utf8")


def key(fen):
    rows = fen.split()[0].split("/")
    if fen.split()[1] == "b":
        rows = [r.swapcase() for r in reversed(rows)]
    return min("/".join(rows), "/".join(r[::-1] for r in rows))


def verify_state(s, fen):
    assert boardkey(s["fen"]) == boardkey(fen)
    assert s["turn"] == ("red" if fen.split()[1] == "w" else "black")
    assert s["variant"] == "xiangqi"


with (WORK / "delivered.jsonl").open("w", encoding="utf8", newline="\n") as export:
    for no, r in enumerate(
        db.execute(
            "select i.*,v.lesson,v.payload from items i join player v using(no) order by i.no"
        ),
        1,
    ):
        pid = r["puzzle_id"]
        assert r["no"] == no == (r["map"] - 1) * 45 + (r["stone"] - 1) * 3 + r["slot"]
        assert f"#{no:04d}   {pid}   " in text
        src = source[pid]
        m = r["map"]
        mode = r["mode"]
        topic = r["topic"]
        if m >= 140:
            assert r["mode"] != "open"
        if topic:
            assert topic in src["themes"]
            if r["purpose"] == "focus":
                focus[topic].add(m)
            else:
                assert min(focus[topic]) < m
        assert src["gameId"] == r["source_game"] and revisions[pid] == r["revision"]
        obj = json.loads(r["payload"])
        print(r["payload"], file=export)
        g = obj["game"]
        p = obj["puzzle"]
        guide = json.loads(r["lesson"])
        assert (
            no == guide["no"]
            and pid == p["id"] == guide["id"]
            and r["revision"] == guide["revision"]
        )
        assert g["initialFen"] == src["fen"] and p["playback"] == src["playback"]
        assert g["moves"] == src["line"].split()[:1]
        assert g["moves"][0] in g["states"][0]["legalMoves"]
        assert p["state"] == g["states"][1] and p["state"]["fen"] == r["display_fen"]
        assert not src["retired"] and pid not in seen and src["gameId"] not in games
        norm = key(r["display_fen"])
        assert norm not in roots
        seen.add(pid)
        games.add(src["gameId"])
        roots.add(norm)
        assert (
            p["solution"] == src["playback"]["solutions"][0] == r["main_line"].split()
        )
        expected = defaultdict(list)
        checks = []
        alts = dict(
            db.execute("select branch,states from alternative_states where no=?", (no,))
        )
        ends = {
            e["branch"]: e
            for e in db.execute("select * from endings where no=?", (no,))
        }
        assert len(ends) == len(p["playback"]["solutions"]) == len(alts) + 1
        solutions = p["playback"]["solutions"]
        assert guide["version"] == 2
        assert (
            len(solutions)
            == r["solution_count"]
            == guide["solutions"]
            == (1 if m <= 139 else 2)
        )
        if m <= 139:
            assert guide["choiceTurn"] is None and r["choice_turn"] is None
        else:
            assert r["purpose"] == "choice" and topic in THEMES
            a, b = solutions
            assert len(a) == len(b) and len(a) % 2 == 1
            difference = [j for j in range(len(a)) if a[j] != b[j]]
            assert len(difference) == 1 and difference[0] % 2 == 0
            assert guide["choiceTurn"] == r["choice_turn"] == 1 + difference[0] // 2
            assert all(end["outcome"] == "checkmate" for end in ends.values())
            total["choice_puzzles"] += 1
        for ix, l in enumerate(solutions):
            assert 2 * r["moves"] - 1 == len(l)
            states = p["solutionStates"] if ix == 0 else json.loads(alts[ix])
            assert len(states) == len(l) + 1 and states[0] == p["state"]
            fs = FenState(src["fen"])
            fs.push(g["moves"][0])
            verify_state(states[0], fs.fen())
            for j, mv in enumerate(l):
                assert mv in states[j]["legalMoves"] and states[j]["gameResult"] == "*"
                if j % 2 == 0:
                    expected[" ".join(l[:j])].append(mv)
                fs.push(mv)
                verify_state(states[j + 1], fs.fen())
                assert states[j + 1]["ply"] == states[j]["ply"] + 1
                if not ix and not j % 2:
                    checks.append(len(states[j + 1]["legalMoves"]))
            end = ends[ix]
            assert (
                end["line"] == " ".join(l)
                and guide["feedback"][end["line"]] == end["feedback"]
            )
            if r["objective"] == "mate":
                assert states[-1]["legalMoves"] == [] and end["outcome"] == (
                    "checkmate" if states[-1]["check"] else "stalemate"
                )
            else:
                assert p["playback"]["startingCp"] > 0 and end["outcome"] == "tactic"
            if m == 1:
                assert topic == DC and len(l) == 1 and r["solver_pieces"] == "C"
            if m == 2 and r["purpose"] == "return":
                assert len(l) == 1 and topic == DC
            if m == 2 and r["purpose"] == "focus":
                assert (
                    topic == DC and len(l) == 3 and squares(l[0])[1] == squares(l[2])[0]
                )
                assert (
                    decode_position(states[0]["fen"])[squares(l[0])[0]].upper() == "C"
                )
                if not ix:
                    assert not states[1]["check"]
            if m == 4 and topic == WG:
                assert (
                    states[1]["check"]
                    and len(states[1]["legalMoves"]) == 1
                    and r["solver_pieces"] == "RR"
                )
                assert (
                    squares(l[0])[1] == squares(l[2])[0]
                    and squares(l[1])[1] == squares(l[2])[1]
                )
            total["lines"] += 1
            total["all_solution_plies"] += len(l)
        assert json.loads(r["reply_counts"]) == checks
        assert set(guide["turns"]) == set(expected)
        assert len(guide["feedback"]) == len(ends)
        for after, moves in expected.items():
            a = guide["turns"][after]
            moves = list(dict.fromkeys(moves))
            arrows = [
                {"from": squares(mv)[0], "to": squares(mv)[1], "brush": "green"}
                for mv in moves
            ]
            stars = list(dict.fromkeys(x["to"] for x in arrows))
            pieces = [
                {"from": o, "brush": "yellow"}
                for o in dict.fromkeys(x["from"] for x in arrows)
            ]
            assert (
                a["help"]["marks"] == arrows
                and a["help"]["stars"] == stars
                and a["help"]["text"]
            )
            if len(moves) == 2:
                assert m > 139 and len(after.split()) == 2 * (r["choice_turn"] - 1)
                total["branch_points"] += 1
                if mode == "model":
                    total["dual_arrows"] += 1
            else:
                assert len(moves) == 1
            arrow = mode == "model" or (
                mode == "opening" and len(after.split()) // 2 < r["moves"] - 3
            )
            assert a["mark"] == (
                "arrowStar" if arrow else "piece" if mode == "piece" else "none"
            )
            assert a["marks"] == (
                arrows if arrow else pieces if mode == "piece" else []
            )
            assert a["stars"] == (stars if arrow else [])
            if arrow:
                assert a["text"]
            if mode in ("open", "recall", "practice"):
                assert a["text"] is None
            if not after and a["text"]:
                assert (m, a["text"]) not in first_prompts
                first_prompts.add((m, a["text"]))
            if mode == "piece" and a["text"]:
                assert not any(char.isdigit() for char in a["text"])
            total["prefixes"] += 1
        rating = guide["rating"]
        base = (
            "mix"
            if 120 <= m <= 139
            else "tactic"
            if r["objective"] == "tactic"
            else "kill"
        )
        assert base == r["baseline"] == rating["baseline"]
        factor = rating["percent"]
        assert (
            factor == r["retained_percent"]
            and factor
            in {
                "model": {0},
                "opening": {0},
                "piece": {15},
                "verbal": {35},
                "practice": (
                    {50 if m <= 144 else 75 if m < 150 else 100}
                    if m >= 140
                    else {50, 75}
                ),
                "recall": {100},
                "open": {min(100, 25 + 5 * (m - 120))},
            }[mode]
        )
        w, l = {"kill": (10, 40), "tactic": (20, 70), "mix": (100, 100)}[base]
        loss_factor = 0 if mode in ("model", "opening") else 100
        assert (
            [
                rating[k]
                for k in ("winBP", "lossBP", "provisionalWinBP", "provisionalLossBP")
            ]
            == [
                factor * w,
                loss_factor * l,
                factor * max(10, w - 20),
                loss_factor * max(10, l - 70),
            ]
            == [
                r[k]
                for k in (
                    "win_bp",
                    "loss_bp",
                    "provisional_win_bp",
                    "provisional_loss_bp",
                )
            ]
        )
        if m <= 18:
            assert r["moves"] <= 2
        if 120 <= m <= 139:
            assert mode == "open" and not any(guide["feedback"].values())
            assert last_n < 5 or r["moves"] < 5
        last_n = r["moves"]
        total["moves"] += r["moves"]
        total["main_plies"] += len(p["solution"])
        statuses[mode] += 1
        outcomes[r["outcome"]] += 1
assert (
    set(focus) == set(THEMES + [FORK, SWAP])
    and len(roots) == len(seen) == len(games) == 6750
)
assert total["branch_points"] == total["choice_puzzles"] == 495
assert (
    total["dual_arrows"]
    == db.execute(
        "select count(*) from items where map>139 and mode='model'"
    ).fetchone()[0]
)
assert total["lines"] == 7245
for n in range(140, 151):
    assert (
        db.execute(
            "select count(*) from items where map=? and solution_count=2", (n,)
        ).fetchone()[0]
        == 45
    )
    if n < 150:
        assert (
            db.execute(
                "select count(*) from items i join turns t using(no) where i.map=? and t.mark='arrowStar' and json_array_length(t.marks)=2",
                (n,),
            ).fetchone()[0]
            > 0
        )
assert all(len(focus[t]) > 0 for t in THEMES)
assert total["prefixes"] == db.execute("select count(*) from turns").fetchone()[0]
print("Verified", len(roots), "distinct starts and source games")
print(dict(total), dict(statuses), dict(outcomes))
for name in ("README.md", "pedagogy.md", "maps.md", "maintenance.md"):
    assert db.execute("SELECT markdown FROM reading WHERE name=?", (name,)).fetchone()[
        0
    ] == (OUT / name).read_text(encoding="utf8")
print("All four guides match the embedded copies.")
db.close()
