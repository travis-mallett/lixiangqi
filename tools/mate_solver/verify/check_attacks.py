#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Bind proposed strategies to exact inputs and independently replayed boards."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(path):
    result = sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1 << 20), b""):
            result.update(chunk)
    return result.hexdigest()


def fields(path):
    with path.open(encoding="utf-8-sig") as stream:
        for row in stream:
            yield row.rstrip("\r\n").split("\t")


def json_rows(path):
    with path.open(encoding="utf-8-sig") as stream:
        if path.suffix == ".json":
            yield from json.load(stream)
        else:
            for line in stream:
                yield json.loads(line)


def board_key(fen):
    layout, turn = fen.split()[:2]
    layout = layout.translate(str.maketrans("hHeE", "nNbB"))
    return layout + " " + ("w" if turn == "r" else turn)


def submitted_board(fen, prefix):
    # This independent representation checks identity, not legality. The
    # Java referee must also replay the complete prefix under puzzle rules.
    layout, turn = board_key(fen).split()
    ranks = [list(re.sub(r"\d", lambda m: "." * int(m[0]), row)) for row in layout.split("/")]
    require(len(ranks) == 10 and all(len(row) == 9 for row in ranks), "Malformed board")
    for move in prefix:
        require(re.fullmatch("[a-i][0-9][a-i][0-9]", move), "Malformed UCI")
        a, b = 9 - int(move[1]), ord(move[0]) - 97
        x, y = 9 - int(move[3]), ord(move[2]) - 97
        piece = ranks[a][b]
        require(piece != "." and piece.isupper() == (turn == "w"), "Bad origin")
        ranks[x][y], ranks[a][b] = piece, "."
        turn = "b" if turn == "w" else "w"
    rows = [re.sub(r"\.+", lambda m: str(len(m[0])), "".join(row)) for row in ranks]
    return "/".join(rows) + " " + turn


def paired(opts):
    source = {}
    if opts.manifest:
        for c in json_rows(opts.manifest):
            require(c["id"] not in source, "Duplicate manifest ID")
            source[c["id"]] = c
    seen = set()
    for row, capture in zip(fields(opts.cases), json_rows(opts.captured), strict=True):
        k, fen, prefix, turns = row
        moves = prefix.split()
        require(k not in seen and k == capture["id"], "Repeated or reordered case " + k)
        seen.add(k)
        require((fen, moves, int(turns)) == (capture["fen"], capture["moves"], capture["remaining"]),
                "Engine input mismatch " + k)
        require(capture["mode"] == 1 and capture["budget"] == opts.nodes, "Different workload " + k)
        require(len(moves) >= 2 and len(moves) % 2 == int(opts.counter), "Unexpected side to move " + k)
        identity = " ".join(fen.split()[:2]) + " - - 0 1 moves " + " ".join(moves) + "/" + turns
        key = sha256(identity.encode()).hexdigest()
        if opts.manifest:
            c = source[k]
            require((c["fen"].split()[:2], c["moves"], c["remaining"]) == (fen.split()[:2], moves, int(turns)),
                    "Source manifest mismatch " + k)
            require(c.get("hash", key) == key, "Manifest hash mismatch " + k)
        height, boards, strategy = capture["height"], capture["boards"], capture["strategy"]
        require(0 <= height <= int(turns) and 0 < boards <= 1500000, "Invalid size " + k)
        require(bool(height) == bool(strategy) and re.fullmatch("([a-i][0-9][a-i][0-9])*", strategy), "Malformed strategy " + k)
        site = " ".join(re.sub(r"\d", lambda m: str(int(m[0]) + 1), step) for step in moves)
        requests = [[k, fen, site, turns, ""]]
        if height:
            requests.append([k, fen, site, turns, str(height), str(boards), strategy])
        yield capture, submitted_board(fen, moves), key, requests
    require(seen, "Empty input")


def main(opts):
    base = str(opts.output)
    jinput = Path(base + ".java.tsv")
    joutput = Path(base + ".checked.tsv")
    commit = Path(base + ".binding.json")
    evidence = Path(base + ".evidence.jsonl")
    identity = {"input": digest(opts.cases), "capture": digest(opts.captured), "nodes": opts.nodes,
                "counter": opts.counter,
                "manifest": digest(opts.manifest) if opts.manifest else None}
    if opts.stage == "prepare":
        total = proposals = boards = 0
        with jinput.open("x", encoding="utf-8", newline="\n") as sink:
            for c, _, _, requests in paired(opts):
                total += 1
                if c["height"]:
                    proposals += 1
                    boards += c["boards"]
                for request in requests:
                    print(*request, sep="\t", file=sink)
        identity["request"] = digest(jinput)
        with commit.open("x", encoding="utf-8") as sink:
            json.dump(identity, sink, indent=2)
        print(total, "bound roots,", proposals, "candidate strategies,", boards, "boards")
        return
    identity["request"] = digest(jinput)
    require(identity == json.loads(commit.read_bytes()), "Changed files since Java preparation")
    checked = fields(joutput)
    submitted = fields(jinput)
    results = []
    verified = 0
    for c, expected, key, requests in paired(opts):
        k = c["id"]
        for request in requests:
            require(next(submitted) == request, "Java input changed " + k)
        id0, actual, legal, quiet = next(checked)
        require(id0 == k and board_key(actual) == expected and legal and quiet == "0", "Wrong post-move board " + k)
        result = {f: c[f] for f in ("id", "fen", "moves", "remaining", "signal", "budget", "first")}
        result.update(hash=key, board=expected, status="unknown", counter=opts.counter)
        if c["height"]:
            hit, d, count, edges, leaves = next(checked)
            require(hit == k and [int(d), int(count)] == [c["height"], c["boards"]] and int(leaves) > 0,
                    "Independent replay mismatch " + k)
            result.update(status="win", upper=int(d), boards=int(count), branches=int(edges), leaves=int(leaves))
            verified += 1
        results.append(result)
    require(next(submitted, None) is None and next(checked, None) is None, "Extra referee row")
    with evidence.open("x", encoding="utf-8", newline="\n") as sink:
        for result in results:
            print(json.dumps(result, separators=(",", ":")), file=sink)
    print(len(results), "independent roots,", verified, "verified winning strategies,", len(results) - verified, "unknown")
    print("Evidence SHA-256", digest(evidence))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=("prepare", "verify"))
    parser.add_argument("--cases", required=True, type=Path)
    parser.add_argument("--captured", required=True, type=Path)
    parser.add_argument("--nodes", required=True, type=int)
    parser.add_argument("--counter", action="store_true",
                        help="Replay after a fixed defense. A verified win is for the original defender.")
    parser.add_argument("--output", required=True, type=Path, help="Prefix for Java requests, responses and final evidence")
    parser.add_argument("--manifest", type=Path, help="Optional original JSON array or JSONL file, including all selected rows")
    main(parser.parse_args())
