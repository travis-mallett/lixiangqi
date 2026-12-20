#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Record cold, single-worker search trajectories without leaking reference labels."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
from queue import Empty, Queue
import re
from subprocess import Popen, PIPE
import threading
from time import perf_counter_ns

# Keep only a finished iteration. Bounds, a partial final depth, and an
# earlier mate distance by themselves cannot establish a game outcome.
LINE = re.compile(r"^info depth (\d+) seldepth (\d+) multipv 1 score (cp|mate) (-?\d+) "
                  r"nodes (\d+) .*?time (\d+) pv (.+)$")
MOVE = re.compile(r"[a-i]\d[a-i]\d")


def read_cases(path):
    if path.suffix == ".jsonl":
        with path.open(encoding="utf-8-sig") as f:
            yield from (json.loads(line) for line in f)
    else:
        yield from json.loads(path.read_text(encoding="utf-8-sig"))


def root(c):
    return " ".join(c["fen"].split()[:2]) + " - - 0 1 moves " + " ".join(c["moves"])


def identity(case):
    return hashlib.sha256((root(case) + "/" + str(case["remaining"])).encode()).hexdigest()


def measure(args, c, send, engine, on_depth=None):
    trace = []
    start = perf_counter_ns()
    stopping = False
    send("position fen " + root(c))
    mode = f" puzzlemate {c['remaining']}" if args.puzzle else ""
    # A stop at the node limit can produce an interrupted final iteration
    # without a lower/upper bound. Pay for an extra sentinel node, then
    # discard the interrupted row even if it is the only one at that depth.
    send(f"go depth 64 nodes {args.nodes + 1}" + mode)
    for line in engine.stdout:
        elapsed = (perf_counter_ns() - start) / 1e6
        if "ERROR:" in line:
            raise RuntimeError(line)
        if line.startswith("bestmove "):
            best = line.split()[1]
            break
        match = LINE.match(line)
        if match and not stopping:
            depth, sel, kind, score, nodes, time, pv = match.groups()
            moves = pv.split()
            if not all(MOVE.fullmatch(m) for m in moves):
                raise ValueError(line)
            if int(nodes) <= args.nodes and (not trace or int(depth) > trace[-1][1]):
                trace.append([int(nodes), int(depth), int(sel), int(time), round(elapsed, 4),
                              int(score) if kind == "cp" else None,
                              int(score) if kind == "mate" else None, "".join(moves)])
                if on_depth is not None and on_depth(trace):
                    # Keep draining the worker to its actual return boundary.
                    # A later packet must not change this forecast.
                    send("stop")
                    stopping = True
    else:
        raise RuntimeError("Unexpected engine EOF at " + c["id"])
    if not MOVE.fullmatch(best):
        raise ValueError("Missing legal move at " + c["id"])
    return {"id": c["id"], "hash": identity(c), "nodes": args.nodes, "puzzle": args.puzzle,
            "sentinel": True, "ms": round(elapsed, 4), "best": best, "trace": trace}


@contextmanager
def prepared(args, speed=None):
    # The engine never sees IDs, solutions, labels, stage or other features.
    env = os.environ.copy()
    if speed is not None:
        env["LXQ_STUDY_SPEED"] = str(speed)
    with Popen([args.engine], text=True, encoding="utf-8", stdin=PIPE, stdout=PIPE, env=env,
               creationflags=0x08000000 if os.name == "nt" else 0) as engine:
        def send(command):
            engine.stdin.write(command + "\n")
            engine.stdin.flush()

        def wait(end):
            for line in engine.stdout:
                if line.strip() == end:
                    return
                if "ERROR:" in line or (line.startswith("uciok") and end != "uciok"):
                    raise RuntimeError("Wrong build or UCI error waiting for " + end + " at " + line)
            raise RuntimeError("Engine closed before " + end)

        try:
            send("uci")
            if speed is not None:
                wait("LXQ_STUDY_SPEED " + str(speed))
            wait("uciok")
            send("setoption name EvalFile value " + str(args.network.resolve()))
            send("setoption name Hash value 16")
            send("setoption name Threads value 1")
            send("isready")
            wait("readyok")
            def clear():
                send("ucinewgame")
                send("isready")
                wait("readyok")

            yield clear, send, engine
        finally:
            if engine.poll() is None:
                send("quit")


def worker(args, todo, lock, out, observe, speed=None):
    with prepared(args, speed) as (clear, send, engine):
        while True:
            try:
                c = todo.get_nowait()
            except Empty:
                break
            clear()
            row = observe(args, c, send, engine)
            with lock:
                print(json.dumps(row, separators=(",", ":")), file=out, flush=True)
                if todo.qsize() % 500 == 0:
                    print(todo.qsize(), "remaining", flush=True)


def run(args, cases, observe=measure, speed=None):
    todo = Queue()
    for case in cases.values():
        todo.put(case)
    lock = threading.Lock()
    with args.output.open("a" if args.resume else "x", encoding="utf-8", newline="\n") as out:
        with ThreadPoolExecutor(args.jobs) as pool:
            futures = [pool.submit(worker, args, todo, lock, out, observe, speed) for _ in range(args.jobs)]
            for future in futures:
                future.result()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--engine", type=Path, required=True)
    parser.add_argument("--network", type=Path, default=Path(".runtime/pikafish/pikafish.nnue"))
    parser.add_argument("--corpus", type=Path, action="append", required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--nodes", type=int, default=32768)
    parser.add_argument("--puzzle", action="store_true", help="For a playback build with iteration logging")
    parser.add_argument("--jobs", type=int, choices=range(1, 17), default=1)
    parser.add_argument("--resume", action="store_true")
    args = parser.parse_args()
    if not args.network.is_file() or args.nodes <= 0:
        parser.error("Provide a local NNUE and positive node limit")
    cases = {}
    for path in args.corpus:
        for case in read_cases(path):
            if case["id"] in cases or not all(MOVE.fullmatch(m) for m in case["moves"]):
                raise ValueError("Invalid or duplicate case " + case["id"])
            cases[case["id"]] = case
    if args.resume:
        for row in read_cases(args.output):
            if (row["hash"] != identity(cases.pop(row["id"])) or row["nodes"] != args.nodes
                    or row["puzzle"] != args.puzzle or not row.get("sentinel")):
                raise ValueError("Incompatible prior run")
    run(args, cases)


if __name__ == "__main__":
    main()
