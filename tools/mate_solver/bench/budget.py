#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Rate sensitivity of one local UCI worker. This is not a device benchmark."""

import argparse
from contextlib import ExitStack
import hashlib
import json
import os
from pathlib import Path
import re
from time import perf_counter_ns

from evidence import unique
from forecast import MOVE, identity, prepared, read_cases, run

SQUARES = re.compile(r"([a-i])(10|[1-9])([a-i])(10|[1-9])")


def allowed(c):
    moves = []
    for move in c["legal"]:
        m = SQUARES.fullmatch(move)
        if not m:
            raise ValueError("bad site coordinates at " + c["id"])
        a, b, x, y = m.groups()
        moves.append(a + str(int(b) - 1) + x + str(int(y) - 1))
    if not moves or len(set(moves)) != len(moves) or len(moves) != c.get("defenses", len(moves)):
        raise ValueError("invalid legal list at " + c["id"])
    return moves


def parse(line):
    tokens = line.split()
    if (tokens[:2] != ["info", "depth"] or "score" not in tokens or "pv" not in tokens
            or "lowerbound" in tokens or "upperbound" in tokens):
        return
    i = tokens.index("score")
    kind, value = tokens[i + 1:i + 3]
    proved = tokens[i + 3] == "proved"
    pv = tokens[tokens.index("pv") + 1:]
    if (kind not in ("cp", "mate", "nomate") or not pv or not all(MOVE.fullmatch(m) for m in pv)
            or (kind == "nomate" and (not proved or len(pv) != 1))):
        raise ValueError("invalid score " + line)
    result = {k: int(tokens[tokens.index(k) + 1]) for k in ["depth", "nodes", "time"]}
    result.update({kind: int(value), "proof": proved, "pv": pv})
    return result


def clock_cycles(engine):
    # Work counter for this benchmark's own child only. Windows accounts
    # cycles separately from time blocked on the scheduler. No conversion
    # to target latency is valid without a processor-specific calibration.
    import ctypes
    from ctypes.wintypes import HANDLE
    cycles = ctypes.c_ulonglong()
    if not ctypes.windll.kernel32.QueryProcessCycleTime(HANDLE(int(engine._handle)), ctypes.byref(cycles)):
        raise ctypes.WinError()
    return cycles.value


def observe(args, c, send, engine):
    r = c["remaining"]
    moves = allowed(c)
    reserve = min(2 * args.input_ms, 400)
    budget = 4000 - args.input_ms - reserve
    go = f"go movetime {budget} puzzlemate {r} searchmoves " + " ".join(moves)
    fen = re.sub(r"\s+\d+\s+(\d+)\s*$", r" 0 \1", c["fen"])
    setup = "position fen " + fen + " moves " + " ".join(c["moves"])
    score = None
    before = clock_cycles(engine) if os.name == "nt" else None
    start = perf_counter_ns()
    send(setup)
    send(go)
    for line in engine.stdout:
        if line.startswith("bestmove "):
            wall = (perf_counter_ns() - start) / 1e6
            best = line.split()[1]
            break
        if "ERROR:" in line:
            raise RuntimeError(line)
        score = parse(line) or score
    else:
        raise RuntimeError("Unexpected EOF at " + c["id"])
    # The UCI wall time includes sending the position, dispatch and bestmove
    # transfer. It is deliberately charged at the same rate as computation.
    # Input and final line validation are scenario parameters in target ms.
    finish = args.input_ms + wall * 1000 / args.speed
    row = dict(id=c["id"], hash=identity(c), group=c["group"], speed=args.speed,
               threads=1, mode="sensitivity", inputMs=args.input_ms, replayMs=args.replay_ms,
               movetime=budget, best=best, wallMs=wall, bestmoveMs=finish, ms=finish + args.replay_ms)
    if before is not None:
        row["cycles"] = clock_cycles(engine) - before
    if score is None or score["pv"][0] != best or best not in moves:
        row["unscored"] = True
        return row
    row.update(score)
    if "nomate" in row:
        if row.pop("nomate") != r:
            raise ValueError("wrong allowance at " + c["id"])
        row["noMate"] = r
    # A selective win signal still needs a separate legal line check and
    # complete strategy audit. There is no product grade in this record.
    mate = -row.get("mate", 0)
    row["signal"] = 0 < mate <= r and len(score["pv"]) == 2 * mate
    return row


def paired(args, cases):
    """AB or BA within each game, single worker active, both hashes cold."""
    other = argparse.Namespace(**vars(args))
    other.engine = args.compare_engine
    with ExitStack() as stack:
        pair = [stack.enter_context(prepared(a, args.speed)) for a in (args, other)]
        outputs = [stack.enter_context(p.open("x", encoding="utf-8", newline="\n"))
                   for p in (args.output, args.compare_output)]
        order = sorted(cases.values(), key=lambda c: hashlib.sha256(
            ("paired-order-v1/" + identity(c)).encode()).digest())
        for i, c in enumerate(order):
            # The game hash fixes the order without outcome or difficulty information.
            first = hashlib.sha256(("paired-arms-v1/" + c["game"]).encode()).digest()[0] & 1
            results = {}
            for arm in (first, 1 - first):
                clear, send, engine = pair[arm]
                clear()
                row = observe(args, c, send, engine)
                row["first"] = arm == first
                results[arm] = row
            for arm, out in enumerate(outputs):
                print(json.dumps(results[arm], separators=(",", ":")), file=out, flush=True)
            if (len(order) - i - 1) % 500 == 0:
                print(len(order) - i - 1, "pairs remaining", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("engine", "corpus", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--network", type=Path, default=Path(".runtime/pikafish/pikafish.nnue"))
    parser.add_argument("--jobs", type=int, choices=range(1, 17), default=1)
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("--compare-engine", type=Path, help="Second clock-probe build for paired comparisons")
    parser.add_argument("--compare-output", type=Path, help="New file for that arm, in the same case order")
    parser.add_argument("--speed", type=int, required=True, help="Permille of native throughput, 1-1000")
    parser.add_argument("--input-ms", type=int, required=True)
    parser.add_argument("--replay-ms", type=int, required=True)
    args = parser.parse_args()
    if (bool(args.compare_engine) != bool(args.compare_output)
            or args.compare_engine and (args.resume or args.jobs != 1 or args.output == args.compare_output)):
        parser.error("Use two distinct new files and one job for a paired run")
    if (not 0 < args.speed <= 1000 or not 0 <= args.input_ms <= 3100 or args.replay_ms < 0
            or not args.network.is_file()):
        parser.error("Invalid scenario or missing network")
    cases = unique(read_cases(args.corpus))
    for c in cases.values():
        if not 1 <= c["remaining"] <= 48 or not c["moves"] or not all(MOVE.fullmatch(m) for m in c["moves"]):
            raise ValueError("incompatible input at " + c["id"])
        allowed(c)
    if args.compare_engine:
        paired(args, cases)
        return
    if args.resume:
        for row in read_cases(args.output):
            if (row["hash"] != identity(cases.pop(row["id"])) or row["speed"] != args.speed
                    or row["inputMs"] != args.input_ms or row["replayMs"] != args.replay_ms):
                raise ValueError("incompatible run")
    run(args, cases, observe, args.speed)


if __name__ == "__main__":
    main()
