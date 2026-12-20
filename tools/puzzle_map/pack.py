"""Pack a standalone, read-only curriculum. Does not contact the live service."""

import json
import sqlite3
from collections import Counter
from xml.etree import ElementTree

from branches import signature
from choices import DUAL_INTRO, split_at
from inventory import (
    DB,
    DIGEST,
    FORK,
    HERE,
    INVENTORY,
    OUT,
    ROOT,
    SID,
    SWAP,
    THEMES,
    WORK,
    candidates,
)
from language import action, close_text, copy, first_map, policy, type_of
from payload import payloads
from plan import plan
from readers import reading


def compact(x):
    return json.dumps(x, ensure_ascii=False, separators=(",", ":"))


def join(moves):
    return " ".join(moves)


def index_topics():
    names = {
        s.get("name"): s.text
        for s in ElementTree.parse(
            ROOT / "translation/source/puzzleTheme.xml"
        ).getroot()
    }
    return {t: names[t] for t in THEMES + [FORK, SWAP]}


def section(db, table, *values):
    db.execute(f"INSERT INTO {table} VALUES ({','.join('?' for _ in values)})", values)


def pack():
    assert (WORK / "branch-key").read_text() == signature()
    package = WORK / "new.sqlite3"
    if package.exists():
        package.unlink()
    db = sqlite3.connect(package)
    db.executescript((HERE / "schema.sql").read_text(encoding="utf8"))
    entries = json.loads((WORK / "chosen.json").read_text())
    source = json.loads(INVENTORY.read_bytes())
    counts = Counter(
        t for r in source["puzzles"] if not r["retired"] for t in r["themes"]
    )
    revisions = source["publication"]["revisions"]
    ver = source["publication"]["version"]
    del source
    byid = {p.id: p for p in candidates()}
    alt = {
        d["id"]: d for d in map(json.loads, (WORK / "alt.jsonl").open(encoding="utf8"))
    }
    data = {o["puzzle"]["id"]: o for o in payloads({e["id"] for e in entries})}
    names = index_topics()
    meta = {
        "course": "LiXiangQi Puzzle Map",
        "version": "2.0.0",
        "language": "en",
        "snapshot": SID,
        "inventorySHA256": DIGEST,
        "publication": ver,
        "orderSHA256": signature(),
        "maps": len(plan),
        "items": len(entries),
        "stepsPerMap": 15,
        "puzzlesPerStep": 3,
        "arrival": 16,
        "websiteBase": "a02ad75fa6f3ea6da73a62a67aab23bb27cd85ca",
        "arrowBrush": "green",
        "pieceBrush": "yellow",
        "star": "lesson",
        "starMotion": "bounce",
        "reducedMotion": "still",
        "retry": "Try that move again. Look at what changed after the last reply.",
        "hint": "Show the move",
        "complete": "You’ve finished the map.",
        "graduation": "You’ve finished the course. Try Healthy mix to keep practicing.",
        "progression": "completeOnceIncludingCorrection",
        "rerate": "never",
        "optionalHelp": "unrated",
        "puzzleRatingUpdates": "none",
    }
    for k, v in meta.items():
        section(db, "metadata", k, str(v))
    for i, (t, name) in enumerate(names.items(), 1):
        section(db, "topics", t, i, name, copy[t]["intro"], counts[t])
    for m in plan:
        theme = m.t if m.t in copy else None
        kind = "lesson" if theme else "contrast" if m.t == "recall" else m.t
        intro = copy[theme]["intro"] if theme and first_map[theme] == m.no else None
        if m.no == 140:
            intro = DUAL_INTRO
        section(
            db,
            "maps",
            m.no,
            m.title,
            m.lesson,
            theme,
            kind,
            intro,
            (m.no - 1) * 45 + 1,
            m.no * 45,
        )
    levels = {}
    rises = {}
    for e in entries:
        if e["kind"] == "focus":
            m = plan[e["map"] - 1]
            depth = byid[e["id"]].n
            if (
                m.no in levels
                and depth > levels[m.no]
                and e["index"] > m.show + m.point
            ):
                rises[m.no] = e["index"]
            levels[m.no] = depth
            e["rise"] = e["index"] - rises.get(m.no, 1000)
    for e in entries:
        no = e["no"]
        m = plan[e["map"] - 1]
        p = byid[e["id"]]
        obj = data[p.id]
        q = obj["puzzle"]
        pb = q["playback"]
        count = len(pb["solutions"])
        split = split_at(pb["solutions"])
        assert count == (1 if m.no <= 139 else 2)
        assert (split is not None) == (m.no >= 140)
        mode = type_of(e, p, m)
        rate = policy(e, p, m, mode)
        sol = q["solution"]
        outcome = "tactic" if p.tactic else "stalemate" if p.stalemate else "checkmate"
        section(
            db,
            "items",
            no,
            m.no,
            1 + (e["slot"] - 1) // 3,
            1 + (e["slot"] - 1) % 3,
            p.id,
            p.game,
            revisions[p.id],
            e["t"] if e["t"] != "mix" else None,
            e["kind"],
            mode,
            pb["objective"],
            outcome,
            count,
            split,
            p.n,
            join(sol),
            q["displayFen"],
            compact(p.replies),
            p.pieces,
            p.switches,
            *rate.values(),
        )
        section(db, "puzzles", no, compact(obj))
        prefixes = set()
        for ix, line in enumerate(pb["solutions"]):
            if ix:
                extra = alt[p.id + "-" + str(ix)]
                states = extra["states"][1:]
            else:
                states = q["solutionStates"]
            assert len(states) == len(line) + 1 and states[0] == q["state"]
            state = states[-1]
            result = "tactic" if p.tactic else state["termination"]
            if not p.tactic:
                assert result in ("stalemate", "checkmate") and not state["legalMoves"]
                assert state["gameResult"] == ("1-0" if p.side == "w" else "0-1")
                assert state["check"] == (result == "checkmate")
            assert ix or result == outcome
            post = close_text(e, p, line, states, mode)
            if count == 2:
                assert result == "checkmate"
            section(db, "endings", no, ix, join(line), result, post)
            if ix:
                section(
                    db,
                    "alternative_states",
                    no,
                    ix,
                    compact(states),
                    compact(extra["labels"][1:]),
                )
            for j, move in enumerate(line):
                assert move in states[j]["legalMoves"], (p.id, ix, j)
                path = line[:j]
                key = join(path)
                if j % 2 == 1 or key in prefixes:
                    continue
                prefixes.add(key)
                a = action(e, p, obj, path, line, j, states, mode)
                section(
                    db,
                    "turns",
                    no,
                    key,
                    1 + j // 2,
                    a["mark"],
                    compact(a["marks"]),
                    compact(a["stars"]),
                    a["text"],
                    compact(a["help"]["marks"]),
                    compact(a["help"]["stars"]),
                    a["help"]["text"],
                )
    db.row_factory = sqlite3.Row
    reading(db)
    db.row_factory = None
    for doc in ["pedagogy.md", "README.md", "maps.md", "maintenance.md"]:
        section(db, "reading", doc, (OUT / doc).read_text(encoding="utf8"))
    db.commit()
    assert db.execute("PRAGMA integrity_check").fetchone() == ("ok",)
    assert not list(db.execute("PRAGMA foreign_key_check"))
    assert db.execute("SELECT count(*) FROM maps").fetchone() == (len(plan),)
    assert not list(
        db.execute(
            "SELECT map FROM stones GROUP BY map HAVING count(*)<>15 OR min(puzzles)<>3 OR max(puzzles)<>3"
        )
    )
    assert db.execute("SELECT count(*) FROM stones").fetchone() == (len(plan) * 15,)
    assert db.execute("SELECT count(*) FROM items").fetchone() == (len(plan) * 45,)
    print(
        "Counts",
        {
            t: db.execute("select count(*) from " + t).fetchone()[0]
            for t in ["maps", "stones", "items", "turns", "endings"]
        },
    )
    db.close()
    package.replace(DB)


if __name__ == "__main__":
    pack()
