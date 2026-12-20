#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Sample unused, live regular mate departures without a search score or time filter."""
import argparse
from collections import Counter, defaultdict
from contextlib import closing
import hashlib
import json
from pathlib import Path
import re
import sqlite3

SEED = "regular-mate-fresh-2026-12-19/"
HISTORY = ("screen", "repeat", "sample", "follow", "six")


def draw(tag):
    return hashlib.sha256((SEED + tag).encode()).hexdigest()


def ply(fen):
    f = fen.split()
    return 2 * (int(f[5]) - 1) + int(f[1] == "b")


def engine(move):
    return re.sub(r"\d+", lambda m: str(int(m[0]) - 1), move)


def site(moves):
    return re.sub(r"\d", lambda m: str(int(m[0]) + 1), " ".join(moves))


def key(fen):
    return " ".join(fen.split()[:2])


def retained(config):
    """Draw a different move at each actual prefix in the six-turn challenge.

    Use only the earlier accepted path, allowance and identities. The
    original departure and the retained reply are both excluded. No result
    of an earlier adjudication enters eligibility or the choice of move.
    """
    previous = json.loads(config.retained.read_text(encoding="utf-8"))
    with (config.history / "six.jsonl").open() as stream:
        paths = {c["id"]: c for c in map(json.loads, stream)}
    games = set()
    with closing(sqlite3.connect(config.db.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        for old in sorted(previous, key=lambda c: draw("retry6/" + c["id"])):
            x = paths[old["id"]]
            moves, n, game = x["moves"][:-1], x["n"], x["game"]
            if (game in games or x["split"] != "test" or x["remaining"] != 6
                    or any(old[k] != x[k] for k in ("moves", "fen", "game", "puzzle", "remaining"))
                    or not x["published"] or x["moves"][-1] in x["published"]
                    or 3 * n - (len(moves) + 1) // 2 != 6 or len(moves) % 2 != 1):
                raise ValueError("wrong retained path at " + old["id"])
            games.add(game)
            doc, = db.execute("SELECT document FROM catalog_live WHERE id=?", (x["puzzle"],)).fetchone()
            p = json.loads(doc)
            snap = p["sourceSnapshot"]
            start = ply(p["fen"]) - ply(snap["initialFen"])
            if (p.get("retired") or p["playback"]["objective"] != "mate" or p["fen"] != x["fen"]
                    or (p.get("gameId") or x["puzzle"]) != game or start < 0
                    or (len(p["playback"]["solutions"][0]) + 1) // 2 != n
                    or engine(snap["moves"][start]) != moves[0]):
                raise ValueError("changed source at " + old["id"])
            yield dict(id=x["id"] + "-adjacent", puzzle=x["puzzle"], game=game, n=n,
                       split=x["split"], turn=len(moves) // 2, remaining=6, group="R6",
                       order=draw("retry6/" + x["id"]), fen=x["fen"], moves=moves,
                       published=site(x["published"]).split(),
                       source=dict(fen=snap["initialFen"], moves=list(map(engine, snap["moves"][:start])) + moves))


def prefixes(solutions, turn, all_branches=False):
    """PuzzleSolutions.next selects the first stored defense at each prefix."""
    replies = {}
    result = set()
    for line in solutions:
        path = tuple(line[:2 * turn])
        if len(path) != 2 * turn or len(line) <= len(path):
            raise ValueError("solution ended before the selected turn")
        if all_branches or all(replies.setdefault(path[:i], path[i]) == path[i]
                               for i in range(1, len(path), 2)):
            result.add(path)
    return result


def select(config):
    # Take one puzzle, solver turn, then distinct solution prefix, per
    # source game. Keep distinct sampling policies on disjoint game splits.
    split = "validation" if config.nearby else "test"
    suffix = "-nearby" if config.nearby else "-fresh"
    screened = {}
    with (config.history / "screen.jsonl").open() as source:
        for line in source:
            c = json.loads(line)
            screened[c["puzzle"]] = c
    groups = defaultdict(list)
    count = 0
    with closing(sqlite3.connect(config.db.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        for row, in db.execute("SELECT document FROM catalog_live"):
            p = json.loads(row)
            if p.get("retired") or p["playback"]["objective"] != "mate":
                continue
            count += 1
            ident = p["_id"]
            old = screened[ident]
            game = p.get("gameId") or ident
            if old["game"] != game or old["fen"] != p["fen"]:
                raise ValueError("catalog changed at " + ident)
            if old["split"] == split:
                groups[game].append(ident)
        if count != len(screened):
            raise ValueError("incomplete screen")
        for game in sorted(groups, key=lambda g: draw("order/" + g)):
            puzzle = min(groups[game], key=lambda p: draw("puzzle/" + p))
            p = json.loads(db.execute("SELECT document FROM catalog_live WHERE id=?", (puzzle,)).fetchone()[0])
            solutions = p["playback"]["solutions"]
            n = (len(solutions[0]) + 1) // 2
            turn = min(range(n), key=lambda t: draw(f"turn/{puzzle}/{t}"))
            branches = prefixes(solutions, turn, config.all_branches)
            prefix = min(branches, key=lambda path: draw("path/" + puzzle + "/" + " ".join(path)))
            published = {s[2 * turn] for s in solutions if tuple(s[:2 * turn]) == prefix}
            setup = p["line"].split()[0]
            snap = p["sourceSnapshot"]
            start = ply(p["fen"]) - ply(snap["initialFen"])
            if start < 0 or snap["moves"][start] != setup:
                raise ValueError("source history disagreement at " + puzzle)
            moves = list(map(engine, (setup, *prefix)))
            r = (4 if n == 2 else 3 * n) - turn - 1
            yield dict(id=puzzle + "-" + str(turn) + suffix, puzzle=puzzle, game=game,
                       split=split, order=draw(game), n=n, turn=turn, group="R" + str(r), remaining=r,
                       fen=p["fen"], moves=moves, published=sorted(published),
                       source=dict(fen=snap["initialFen"], moves=list(map(engine, snap["moves"][:start])) + moves))


def checked_boards(config):
    # Legacy checks also include strategy summaries, whose second field
    # is a distance instead of a FEN. Only accept board fields here.
    for path in [*sorted(config.history.glob("*.checked.tsv")), *config.exclude]:
        with path.open(encoding="utf-8-sig") as f:
            for line in f:
                fields = line.split("\t", 2)
                if len(fields) > 1 and fields[1].count("/") == 9:
                    yield key(fields[1])


def proximity(move, published):
    """Distance from a published destination with the same moving piece.

    If that piece has no other legal live move, try another piece to the
    same square. All remaining moves tie. Inputs use engine coordinates.
    """
    scores = []
    for target in published:
        if move[:2] == target[:2]:
            scores.append((0, abs(ord(move[2]) - ord(target[2])) + abs(int(move[3]) - int(target[3]))))
        elif move[2:] == target[2:]:
            scores.append((1, 0))
    return min(scores, default=(2, 0))


def choose(config, rows, checked):
    seen = set(checked_boards(config))
    used = set()
    # Some large historic engine runs did not need a separate site replay.
    for name in HISTORY:
        with (config.history / (name + ".jsonl")).open() as f:
            for line in f:
                c = json.loads(line)
                if not c.get("skipped"):
                    used.add((c["fen"], tuple(c["moves"])))
    counts = Counter()
    for c, line in zip(rows, checked, strict=True):
        ident, *menu = line.rstrip("\r\n").split("\t")
        if ident != c["id"] or c["split"] != ("validation" if config.nearby else "test"):
            raise ValueError("missing legal menu at " + c["id"])
        live = {}
        for candidate in menu:
            move, fen = candidate.split(" ", 1)
            if move not in c["published"]:
                live[engine(move)] = key(fen)
        eligible = [m for m in live if live[m] not in seen and (c["fen"], (*c["moves"], m)) not in used]
        if not eligible:
            counts["all_seen" if live else "no_alternative"] += 1
            continue
        targets = list(map(engine, c["published"]))
        def priority(m):
            rank = proximity(m, targets) if config.nearby or config.retained else (0, 0)
            return rank, draw("move/" + ident + "/" + m)

        move = min(eligible, key=priority)
        if config.nearby or config.retained:
            kind, distance = proximity(move, targets)
            c["selection"] = ["same_piece", "same_destination", "other"][kind]
            if kind == 0:
                c["offset"] = distance
        c["moves"].append(move)
        c["source"]["moves"].append(move)
        c["board"] = live[move]
        seen.add(c["board"])
        c["available"] = len(eligible)
        del c["published"]
        counts["retained"] += 1
        yield c
    print("Game dispositions", dict(counts))


def write(path, lines):
    with path.open("x", encoding="utf-8", newline="\n") as f:
        for line in lines:
            print(line, file=f)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("step", choices=["select", "choose", "prepare"])
    parser.add_argument("--dir", type=Path, required=True)
    parser.add_argument("--history", type=Path, default=Path(".tools/mate-quality"))
    parser.add_argument("--exclude", action="append", type=Path, default=[])
    pick = parser.add_mutually_exclusive_group()
    pick.add_argument("--nearby", action="store_true",
                      help="Pick a nearby deviation from a separate validation game")
    pick.add_argument("--retained", type=Path, help="Use the six-turn challenge JSON for adjacent moves")
    parser.add_argument("--all-branches", action="store_true",
                        help="Also include secondary saved defenses for the full solution-tree study")
    parser.add_argument("--db", type=Path, default=Path("data/local/puzzle-catalog.sqlite3"))
    c = parser.parse_args()
    if c.all_branches and c.retained:
        parser.error("retained paths are already fixed")
    folder = c.dir
    folder.mkdir(parents=True, exist_ok=True)
    if c.step == "select":
        data = list(retained(c) if c.retained else select(c))
        write(folder / "prefixes.json", [json.dumps(data)])
        write(folder / "menu.tsv", ("\t".join((r["id"], r["fen"], site(r["moves"]), "candidates")) for r in data))
        print(len(data), "games")
    elif c.step == "choose":
        with (folder / "menu.checked.tsv").open() as f:
            data = list(choose(c, json.loads((folder / "prefixes.json").read_text()), f))
        write(folder / "sample.json", [json.dumps(data)])
        write(folder / "sample.tsv", ("\t".join((r["id"] + suffix, history["fen"], site(history["moves"]), "live"))
                                     for r in data for suffix, history in [("", r), ("-full", r["source"])]))
    else:
        data = json.loads((folder / "sample.json").read_text())
        with (folder / "sample.checked.tsv").open() as f:
            for r in data:
                for suffix in ("", "-full"):
                    ident, fen, moves, _ = next(f).rstrip().split("\t")
                    if (ident != r["id"] + suffix or key(fen) != r["board"] or not moves
                            or (suffix and r["legal"] != moves.split())):
                        raise ValueError("legal menu disagreement at " + r["id"])
                    r["legal"] = moves.split()
                r["defenses"] = len(r["legal"])
                del r["board"]
            if next(f, None) is not None:
                raise ValueError("extra replay")
        write(folder / "frame.json", [json.dumps(data, separators=(",", ":"))])
        write(folder / "screen.jsonl", (json.dumps({k: v for k, v in r.items() if k not in ("source", "legal")})
                                         for r in data))
        print(len(data), "verified games", hashlib.sha256((folder / "frame.json").read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
