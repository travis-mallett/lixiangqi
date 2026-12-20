"""Enumerate every one-turn win at each solver prefix in the packaged course.

The result compares complete move sets. It makes no claim about the uniqueness
of earlier winning sequences. A line ending in stalemate counts as a win.
"""

import json
import sqlite3
import subprocess
from collections import Counter, defaultdict
from pathlib import Path

from inventory import DB, ROOT, WORK, FenState, boardkey


def positions():
    """Require an empty win set before a final ply. Identical boards can share a rules call."""
    with sqlite3.connect(DB.as_uri() + "?mode=ro", uri=True) as db:
        rows = db.execute(
            "select puzzle_id, payload from items join puzzles using(no) "
            "where objective='mate' order by no"
        )
        for pid, payload in rows:
            puzzle = json.loads(payload)["puzzle"]
            lines = puzzle["playback"]["solutions"]
            expected = defaultdict(set)
            for line in lines:
                assert line and len(line) % 2, (pid, line)
                for j in range(0, len(line) - 1, 2):
                    expected.setdefault(tuple(line[:j]), set())
                expected[tuple(line[:-1])].add(line[-1])
            for prefix, moves in expected.items():
                state = FenState(puzzle["state"]["fen"])
                for move in prefix:
                    state.push(move)
                yield boardkey(state.fen()), pid, prefix, moves


def enumerate_wins(boards):
    request = WORK / "finishes.in"
    result = WORK / "finishes.jsonl"
    with request.open("w", encoding="utf8") as stream:
        for fen, refs in boards.items():
            expected = sorted(set.union(*(ref[2] for ref in refs)))
            print(
                json.dumps({"fen": fen + " - - 0 1", "expect": expected}), file=stream
            )
    java = next((ROOT / ".runtime/jdk-21").glob("*/bin/java.exe"))
    subprocess.run(
        [
            str(java),
            "-Xmx640m",
            "-XX:ActiveProcessorCount=2",
            "--class-path",
            str(ROOT / "target/universal/stage/lib/*"),
            str(Path(__file__).with_name("Nearest.java")),
            str(request),
            str(result),
            str(len(boards)),
        ],
        check=True,
    )
    with result.open(encoding="utf8") as stream:
        for refs, line in zip(boards.values(), stream, strict=True):
            yield refs, json.loads(line)


def check(boards, results):
    counts, outcomes, ids = Counter(), Counter(), set()
    for refs, wins in results:
        for pid, prefix, expected in refs:
            assert expected == wins.keys(), (pid, prefix, expected, wins)
            counts[len(wins)] += 1
            outcomes.update(wins.values())
            ids.add(pid)
    assert ids
    print("Mate puzzles", len(ids), "distinct solver positions", len(boards))
    print(
        "Solver prefixes by number of immediate wins",
        dict(counts),
        "results",
        dict(outcomes),
    )


if __name__ == "__main__":
    boards = defaultdict(list)
    for fen, pid, prefix, moves in positions():
        boards[fen].append((pid, prefix, moves))
    check(boards, enumerate_wins(boards))
