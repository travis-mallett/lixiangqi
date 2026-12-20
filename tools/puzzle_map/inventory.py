"""Read the frozen publication, measure the actual moves and index teaching opportunities."""

import hashlib
import json
import sys
from collections import Counter
from pathlib import Path
from types import SimpleNamespace

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = ROOT / "doc/puzzle-map"
DB = ROOT / "modules/puzzle/curriculum/PuzzleMap.sqlite3"
WORK = ROOT / ".tools/map-course"
WORK.mkdir(exist_ok=True, parents=True)
sys.path[:0] = [str(ROOT), str(ROOT / ".venv/Lib/site-packages")]
from tools.xiangqi_data.puzzle_mining.position import UI_MOVE, FenState, decode_position

SID = "2a35eeb344734a9e940e70c031ae9759"
INVENTORY = ROOT / "data/local/production-snapshots" / SID / "puzzle-inventory.json"
DIGEST = "dc860395db8e25c33cc7dd936a2a7c454fb78693e71776731b6bb02f902ba7ce"
(
    DC,
    WG,
    DR,
    TC,
    SM,
    IB,
    DA,
    CR,
    HE,
    DT,
    SA,
    CP,
    DG,
    TH,
    EL,
    PC,
    OC,
    AN,
    HI,
    HC,
    DH,
    SH,
    SP,
    RB,
    MO,
) = THEMES = [
    "doubleCannons",
    "whiteFacedGeneral",
    "doubleChariotsMate",
    "throatCuttingMate",
    "smotheredCannon",
    "ironBolt",
    "doubleChariotsThreateningAdvisor",
    "crowningMate",
    "heavenAndEarthCannons",
    "doubleToastMate",
    "cannonsSandwichingChariot",
    "centroidPawnMate",
    "doubleGhostsKnocking",
    "threeChariotsHarassingAdvisor",
    "elbowHorse",
    "palcornerHorse",
    "octagonalHorse",
    "anglerHorse",
    "highAnglerHorse",
    "horseCannonMate",
    "doubleHorsesMate",
    "singleHorseCapturesKing",
    "springHorseMate",
    "repatriationOfBuddha",
    "moonScoopingMate",
]
FORK = "winningMaterialByDoubleAttack"
SWAP = "exchangingToWinMaterial"


def read_inventory():
    raw = INVENTORY.read_bytes()
    assert hashlib.sha256(raw).hexdigest() == DIGEST
    data = json.loads(raw)
    return {p["_id"]: p for p in data["puzzles"] if not p["retired"]}


def squares(move):
    a, b, c, d = UI_MOVE.fullmatch(move).groups()
    return a + b, c + d


def boardkey(fen):
    return " ".join(fen.split()[:2])


def describe(r, states):

    pid = r["_id"]
    pb = r["playback"]
    sols = pb["solutions"]
    line = r["line"].split()
    assert line[1:] == sols[0] and len(line) % 2 == 0
    state = FenState(r["fen"])
    state.push(line[0])
    fen = state.fen()
    assert state.position == decode_position(states[1]["fen"])
    side = state.turn
    red = side == "w"
    units = len(state.position)
    turn_check = states[1]["check"]
    root_options = len(states[1]["legalMoves"])
    pieces, victims, checks, replies = "", "", [], []
    for i, m in enumerate(line[1:]):
        start, end = squares(m)
        p = state.position[start].upper()
        if i % 2 == 0:
            pieces += p
            victims += state.position.get(end, "-").upper()
        state.push(m)
        if i % 2 == 0:
            checks.append(int(states[i + 2]["check"]))
            replies.append(len(states[i + 2]["legalMoves"]))
    tactic = pb["objective"] == "tactic"
    if not tactic:
        assert replies[-1] == 0, (pid, line, replies)
    cnt = len(pieces)
    switches = sum(
        squares(a)[1] != squares(b)[0] for a, b in zip(line[1::2], line[3::2])
    )
    forced = all(n == 1 for n in replies[:-1])
    same = switches == 0
    block = (
        cnt == 2
        and forced
        and squares(line[2])[1] == squares(line[3])[1]
        and pieces == "RR"
        and same
    )
    kingsq = next(k for k, v in state.position.items() if v == ("k" if red else "K"))
    cannons = [k for k, v in state.position.items() if v == ("C" if red else "c")]
    axis, job = "", ""
    if DC in r["themes"]:
        assert len(cannons) == 2
        axis = "file" if all(x[0] == kingsq[0] for x in cannons) else "rank"
        cannons.sort(
            key=lambda x: (
                abs(ord(kingsq[0]) - ord(x[0])) + abs(int(x[1:]) - int(kingsq[1:]))
            )
        )
        end = squares(line[-1])[1]
        job = (
            "screen"
            if end == cannons[0]
            else "rear"
            if end == cannons[1]
            else "uncover"
        )
    # Structural measures, not ratings. Fewer switches, branching replies and quiet moves first.
    load = round(
        units * 0.44
        + root_options * 0.12
        + 3 * switches
        + 4 * checks.count(0)
        + 4 * turn_check
        + sum(min(6, x - 1) * 1.3 for x in replies[:-1])
        + min(7, len(sols) - 1) * 0.8
        + 1.3 * sum(x != "-" for x in victims),
        2,
    )
    return {
        "id": pid,
        "tags": r["themes"],
        "game": r["gameId"],
        "root": boardkey(fen),
        "side": side,
        "n": cnt,
        "tactic": tactic,
        "stalemate": not tactic and not checks[-1],
        "pieces": pieces,
        "victims": victims,
        "switches": switches,
        "same": same,
        "block": block,
        "checks": checks,
        "forced": forced,
        "replies": replies,
        "options": root_options,
        "incheck": turn_check,
        "units": units,
        "load": load,
        "branches": len(sols),
        "longest": max((len(line) + 1) // 2 for line in sols),
        "shortest": min((len(line) + 1) // 2 for line in sols),
        "job": job,
        "axis": axis,
        "general": kingsq,
        "move": line[1],
        "last": line[-1],
        "source": r["gameSource"]["type"],
    }


def candidates():
    return [
        SimpleNamespace(**json.loads(line))
        for line in (WORK / "native-features.jsonl").read_text().splitlines()
    ]


if __name__ == "__main__":
    rows = read_inventory()
    with (WORK / "native-features.jsonl").open("w") as stream:
        for row in (WORK / "main.jsonl").open(encoding="utf8"):
            x = json.loads(row)
            r = rows[x["id"]]
            if len(r["playback"]["solutions"]) <= 40 and len(r["line"].split()) <= 20:
                print(json.dumps(describe(r, x["states"])), file=stream)
    all_rows = candidates()
    print("Active", len(rows), "screened", len(all_rows))
    for t in THEMES:
        pool = [p for p in all_rows if t in p.tags and not p.tactic]
        print(t, len(pool), [sum(p.n == n for p in pool) for n in range(1, 7)])
        for n in (1, 2):
            items = [p for p in pool if p.n == n and not p.stalemate]
            print(
                n,
                "roles",
                Counter(p.pieces for p in items).most_common(6),
                "same,forced",
                Counter(p.pieces for p in items if p.same and p.forced).most_common(4),
                "blocks",
                sum(p.block for p in items),
                "stales",
                sum(p.stalemate and p.n == n for p in pool),
            )
    print(
        "DC short",
        Counter(
            (p.axis, p.job, p.n, p.same, p.forced)
            for p in all_rows
            if DC in p.tags and p.n <= 2
        ),
    )
