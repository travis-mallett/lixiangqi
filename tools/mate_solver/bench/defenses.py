#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Feed only the root and remaining allowance to the per-defense research tools."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
from queue import Empty, Queue
import re
import subprocess
import threading

from forecast import read_cases, MOVE


def check_root(c, r):
    for field in ("id", "fen", "moves", "remaining"):
        if c[field] != r[field]:
            raise ValueError("Different input " + field + " at " + c["id"])


def check(c, r, label):
    check_root(c, r)
    data = r["defenses" if label else "features"]
    if not data or not all(MOVE.fullmatch(k) for k in data):
        raise ValueError("Invalid reply set at " + c["id"])
    if c.get("legal"):
        replies = {re.sub(r"\d+", lambda m: str(int(m[0]) - 1), s) for s in c["legal"]}
        if set(data) != replies or len(replies) != len(c["legal"]):
            raise ValueError("Referees disagree at " + c["id"])
    if isinstance(c.get("defenses"), int) and c["defenses"] != len(data):
        raise ValueError("Wrong reply count at " + c["id"])
    if label:
        if not all(type(v) is int and -1 <= v <= c["remaining"] for v in data.values()):
            raise ValueError("Invalid label at " + c["id"])
        status = "loss" if 0 in data.values() else "unknown" if -1 in data.values() else "win"
        if status != r["status"] or set(r["nodes"]) != set(data):
            raise ValueError("Invalid proof summary at " + c["id"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--reference", type=Path)
    mode.add_argument("--features", type=Path)
    mode.add_argument("--probe", type=Path)
    parser.add_argument("--ms", type=int)
    parser.add_argument("--nodes", type=int)
    parser.add_argument("--network", type=Path)
    parser.add_argument("--corpus", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--jobs", type=int, choices=range(1, 17), default=1)
    parser.add_argument("--resume", action="store_true")
    args = parser.parse_args()
    if ((args.nodes is not None and args.features) or (args.network and not args.features)
            or (args.probe and (not args.ms or not args.nodes)) or (args.ms is not None and not args.probe)):
        parser.error("Use --reference [--nodes N], --features [--network NNUE] or --probe --ms N --nodes N")
    cmd = [args.reference or args.features or args.probe]
    if args.nodes is not None:
        cmd.append(str(args.nodes))
    if args.network:
        cmd.append(args.network)
    if args.probe:
        cmd.append(str(args.ms))

    def validate(c, r):
        if not args.probe:
            check(c, r, args.reference)
            return
        check_root(c, r)
        if r["maxNodes"] != args.nodes or r["maxMs"] != args.ms:
            raise ValueError("inconsistent probe limits")
        size = len(r["pv"])
        status = r["status"]
        if not ((status == "unknown" and not size) or (status == "loss" and size == 1)
                or (status == "win" and 0 < size <= 2 * c["remaining"] and size % 2 == 0)):
            raise ValueError("inconsistent proof at " + c["id"])
    cases = {}
    for c in read_cases(args.corpus):
        if c["id"] in cases:
            raise ValueError("duplicate case " + c["id"])
        cases[c["id"]] = c
    if args.resume:
        for r in read_cases(args.output):
            c = cases.pop(r["id"])
            validate(c, r)
            if args.reference and args.nodes is not None and r["limit"] != args.nodes:
                raise ValueError("changed node budget")
            if args.features and bool(args.network) != ("neuralUs" in r):
                raise ValueError("changed measurement mode")
    q = Queue()
    for c in cases.values():
        q.put(c)
    lock = threading.Lock()

    def worker():
        with subprocess.Popen(cmd, text=True, encoding="utf-8", stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE, creationflags=0x08000000 if os.name == "nt" else 0) as child:
            try:
                while True:
                    try:
                        case = q.get_nowait()
                    except Empty:
                        break
                    fields = (case["id"], case["fen"], " ".join(case["moves"]), str(case["remaining"]))
                    print(*fields, sep="\t", file=child.stdin, flush=True)
                    line = child.stdout.readline()
                    if not line:
                        raise RuntimeError("Unexpected EOF at " + case["id"])
                    result = json.loads(line)
                    validate(case, result)
                    with lock:
                        out.write(line)
                        out.flush()
                        if q.qsize() % 500 == 0:
                            print(q.qsize(), "remaining", flush=True)
            finally:
                child.stdin.close()
            if child.wait() != 0:
                raise RuntimeError("Measurement process failed")

    with args.output.open("a" if args.resume else "x", encoding="utf-8", newline="\n") as out:
        with ThreadPoolExecutor(args.jobs) as pool:
            jobs = [pool.submit(worker) for _ in range(args.jobs)]
            for job in jobs:
                job.result()


if __name__ == "__main__":
    main()
