"""Optional local research. Export unrated positions or audit an EXISTING score file.

The game continuation is available only in the audit, never in the export. This
module has no connection to application services and the estimator never imports it.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import random
import sqlite3
from collections import Counter
from contextlib import closing
from pathlib import Path

from tools.xiangqi_data.puzzle_mining.position import FenState, normalized_fen

from ..replay import inventory


def read_only(path: Path):
    db = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
    db.execute("pragma query_only=ON")
    return closing(db)


def snapshot(path: Path):
    with read_only(path) as db:
        (raw,) = db.execute(
            "SELECT value FROM catalog_metadata WHERE key = 'baseline'"
        ).fetchone()
    print("Frozen inventory SHA-256", hashlib.sha256(raw.encode()).hexdigest())
    return json.loads(raw)


def export(data, destination: Path):
    # Reproducible mix of line lengths between native batches.
    puzzles = list(inventory(data))
    random.Random(105).shuffle(puzzles)
    with destination.open("x", encoding="utf-8", newline="\n") as stream:
        for puzzle in puzzles:
            print(json.dumps(puzzle, separators=(",", ":")), file=stream)
    print("Unrated rows", len(puzzles))


def sources(games: Path, puzzles):
    ids = sorted({p["gameId"] for p in puzzles})
    result = {}
    with read_only(games) as db:
        for i in range(0, len(ids), 450):
            chunk = ids[i : i + 450]
            query = (
                "SELECT id, source FROM games WHERE record_kind = 'played_game' "
                "AND statistical_eligible = 1 AND id IN ("
                + ",".join("?" for _ in chunk)
                + ")"
            )
            result.update(db.execute(query, chunk))
    return result


def canonical(board: FenState):
    # Normalize color and file reflection so related diagrams cannot straddle splits.
    cells = [
        (s, p) if board.turn == "w" else (s[0] + str(11 - int(s[1:])), p.swapcase())
        for s, p in board.position.items()
    ]
    mirrored = [(chr(ord("a") + ord("i") - ord(s[0])) + s[1:], p) for s, p in cells]
    return tuple(min(sorted(cells), sorted(mirrored)))


def cohort(data, games: Path, estimates):
    puzzles = [
        p for p in data if not p["retired"] and p["gameSource"]["type"] == "catalog"
    ]
    sites = sources(games, puzzles)
    seen = {}
    groups = {}
    eligible = []
    counts = Counter()

    def root(game):
        while groups[game] != game:
            groups[game] = groups[groups[game]]
            game = groups[game]
        return game

    for p in puzzles:
        game = p["gameId"]
        if game not in sites:
            counts["unmatched or excluded"] += 1
            continue
        snap = p["sourceSnapshot"]
        moves = snap["moves"]
        board = FenState(snap["initialFen"])
        fen = p["fen"].split()
        ply = (
            2 * (int(fen[5]) - board.fullmove)
            + int(fen[1] == "b")
            - int(board.turn == "b")
        )
        if ply < 0 or moves[ply] != p["line"].split()[0]:
            raise ValueError(f"Unmatched setup for {p['_id']}")
        if ply + 1 == len(moves):
            counts["no next move"] += 1
            continue
        for move in moves[:ply]:
            board.push(move)
        if normalized_fen(board.fen()) != normalized_fen(p["fen"]):
            raise ValueError(f"Unmatched position for {p['_id']}")
        board.push(moves[ply])
        key = canonical(board)
        groups.setdefault(game, game)
        if key in seen:
            x, y = root(game), root(seen[key])
            groups[max(x, y)] = min(x, y)
            counts["repeated root"] += 1
        else:
            seen[key] = game
        lines = p["playback"]["solutions"]
        accepts = {line[0] for line in lines}
        eligible.append(
            {
                "id": p["_id"],
                "response": moves[ply + 1],
                "game": game,
                "source": sites[game],
                "finish": p["playback"]["objective"],
                "length": (len(lines[0]) + 1) // 2,
                "single": len(accepts) == 1,
                "hit": int(moves[ply + 1] in accepts),
                "score": estimates[p["_id"]],
            }
        )
    for row in eligible:
        cluster = root(row["game"])
        bucket = (
            int(hashlib.sha256(("xq-human-1|" + cluster).encode()).hexdigest()[:8], 16)
            % 10
        )
        row["cluster"] = cluster
        row["split"] = (
            "development" if bucket < 6 else "validation" if bucket < 8 else "test"
        )
    print("Eligibility", counts, Counter(r["split"] for r in eligible))
    return eligible


def audit(data, games: Path, scores: Path, rivals: bool = False):
    import pandas as pd

    from .agreement import summarize

    with scores.open(encoding="utf-8") as stream:
        estimates = {
            row["id"]: int(row["estimatedElo"]) for row in csv.DictReader(stream)
        }
    frame = pd.DataFrame(cohort(data, games, estimates))
    test = frame[frame.split == "test"]
    for label, subset in [
        ("Validation", frame[frame.split == "validation"]),
        ("Test", test),
        ("Test, single accepted start", test[test.single]),
        ("Test, multi-move mates", test[(test.finish == "mate") & (test.length > 1)]),
        ("Test, other tactics", test[test.finish != "mate"]),
    ]:
        print(label, summarize(subset))
    for name, site in test.groupby("source"):
        print(name, summarize(site))
    if rivals:
        from .rivals import audit_rivals

        audit_rivals(data, test)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "catalog", type=Path, help="Local puzzle-catalog.sqlite3 snapshot"
    )
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--export", type=Path, help="New position-only JSON Lines file")
    mode.add_argument("--scores", type=Path, help="Previously generated estimates CSV")
    parser.add_argument(
        "--games", type=Path, help="Local game catalog, only for the optional audit"
    )
    parser.add_argument(
        "--rivals",
        action="store_true",
        help="Also check the top competing move on the test split using the staged rules",
    )
    args = parser.parse_args()
    if args.rivals and not args.scores:
        parser.error("--rivals requires --scores and --games")
    if bool(args.scores) != bool(args.games):
        parser.error("--scores and --games must be provided together")
    data = snapshot(args.catalog)
    if args.export:
        export(data, args.export)
    else:
        audit(data, args.games, args.scores, args.rivals)


if __name__ == "__main__":
    main()
