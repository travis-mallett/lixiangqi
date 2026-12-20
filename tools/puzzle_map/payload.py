"""Create compact standard puzzle objects. The one-ply game starts just before setup."""

import json

from inventory import WORK, read_inventory


def make_payload(r, trace, strength):
    states = trace["states"]
    pid = r["_id"]
    assert pid == trace["id"]
    labels = trace["labels"]
    first = r["line"].split()[0]
    rules = "unrestricted-v1"
    game = {
        "id": r["gameId"],
        "ruleset": rules,
        "initialFen": r["fen"],
        "moves": [first],
        "states": states[:2],
        "notations": [labels[0]["notation"]],
        "notationsZh": [labels[0]["chineseNotation"]],
        "pgn": labels[0]["notation"],
        "perf": {"key": "xiangqi", "name": "Xiangqi"},
        "rated": False,
        "players": [
            {"color": "white", "name": "Red"},
            {"color": "black", "name": "Black"},
        ],
    }
    pb = r["playback"]
    rating, plays, _ = strength[pid]
    puzzle = {
        "id": pid,
        "ruleset": rules,
        "fen": states[1]["fen"],
        "displayFen": states[1]["fen"],
        "lastMove": first,
        "state": states[1],
        "initialPly": states[0]["ply"],
        "solutionStates": states[1:],
        "solutionLabels": labels[1:],
        "solution": pb["solutions"][0],
        "playback": pb,
        "themes": [t for t in r["themes"] if t != "mate"],
        "rating": rating,
        "plays": plays,
    }
    return {
        "variant": "xiangqi",
        "game": game,
        "puzzle": puzzle,
        "angle": {
            "key": "mix",
            "name": "Puzzle Map",
            "desc": "Find the best move.",
            "icon": "mix.svg",
        },
    }


def payloads(ids):
    rows = read_inventory()
    strength = json.loads((WORK / "strength.json").read_text())
    with (WORK / "main.jsonl").open(encoding="utf8") as f:
        for line in f:
            trace = json.loads(line)
            if trace["id"] in ids:
                yield make_payload(rows[trace["id"]], trace, strength)
