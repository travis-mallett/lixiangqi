"""Freeze openings, play both colors via GTP, and score with the shipping Wasm referee."""
import argparse
import collections
import datetime as dt
import json
import math
import random
import subprocess
import time
from contextlib import ExitStack
from pathlib import Path

import numpy as np

from engine import CANDIDATE, ENGINE, ENGINE_SHA, HERE, ORIGINAL, ORIGINAL_SHA, OUT, ROOT, WORK, Engine, digest, save


class Referee:
    def __init__(self):
        self.p = subprocess.Popen(["node", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", HERE / "referee.mjs"],
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf8")

    def ask(self, move):
        self.p.stdin.write(move + "\n")
        self.p.stdin.flush()
        return json.loads(self.p.stdout.readline())

    def close(self):
        self.p.stdin.close()
        self.p.wait(timeout=5)


def sample_square(engine, choices, rng):
    entries = engine.raw().split("\npolicy\n")[1].split("\npolicyPass")[0].split()
    assert len(entries) == 63
    weights = []
    for s in choices:
        prob = float(entries[(9 - int(s[1])) * 7 + ord(s[0]) - 97])
        weights.append(prob if math.isfinite(prob) else 0)
    total = sum(weights)
    assert total > 0
    return rng.choices(choices, weights=[.9 * w / total + .1 / len(weights) for w in weights])[0]


def openings(engine, ref, count, seed):
    rng = random.Random(seed)
    prior = [r["moves"].split() for r in json.loads((OUT / "positions.json").read_text())["cases"]]
    accepted, positions = [], set()
    for attempt in range(100 * count):
        length = (4, 6, 8, 10, 12, 14)[len(accepted) % 6]
        moves = []
        state = ref.ask("reset")
        engine.position([])
        for ply in range(length):
            legal = state["legal"]
            color = "BW"[ply % 2]
            origin = sample_square(engine, sorted({m[:2] for m in legal}), rng)
            engine.cmd(f"play {color} {origin}")
            dest = sample_square(engine, sorted(m[2:] for m in legal if m.startswith(origin)), rng)
            engine.cmd(f"play {color} {dest}")
            moves.append(origin + dest)
            state = ref.ask(moves[-1])
            if state["outcome"]:
                break
        fen = state["fen"].split()[0]
        if not state["outcome"] and fen not in positions and all(moves != seq[:length] for seq in prior):
            accepted.append(dict(moves=moves, fen=state["fen"]))
            positions.add(fen)
            if len(accepted) == count:
                return accepted
    raise RuntimeError("Could not generate enough unique fresh openings")


def elo(score):
    if score in (0, 1):
        return "-infinity" if score == 0 else "+infinity"
    return 400 * math.log10(score / (1 - score))


def summary(games, seed):
    pairs = collections.defaultdict(list)
    for g in games:
        pairs[g["pair"]].append(g["score"])
    assert all(len(pair) == 2 for pair in pairs.values())
    p = np.array([np.mean(pair) for pair in pairs.values()])
    score = float(p.mean())
    # Independent openings are the sampling units. Hoeffding also covers a pilot
    # with identical pair scores, where resampling would give a misleading point interval.
    radius = math.sqrt(math.log(40) / (2 * len(p)))
    interval = [max(0, score - radius), min(1, score + radius)]
    rng = np.random.default_rng(seed)
    boot = [rng.choice(p, size=(min(250, 20000 - i), len(p))).mean(axis=1) for i in range(0, 20000, 250)]
    percentile = np.quantile(np.concatenate(boot), [.025, .975]).tolist()
    return dict(wins=sum(g["score"] == 1 for g in games), draws=sum(g["score"] == .5 for g in games),
                losses=sum(g["score"] == 0 for g in games), score=score, elo=elo(score),
                pair_scores=p.tolist(), score_95=interval, elo_95=list(map(elo, interval)),
                paired_bootstrap_score_95=percentile, paired_bootstrap_elo_95=list(map(elo, percentile)),
                strength="inconclusive" if interval[0] <= .5 <= interval[1] else "positive" if score > .5 else "negative")


def match(args):
    folder = args.output
    folder.mkdir(parents=True, exist_ok=False)
    assert digest(ENGINE.read_bytes()) == ENGINE_SHA and digest(ORIGINAL.read_bytes()) == ORIGINAL_SHA
    frozen = json.loads((OUT / "freeze.json").read_text())
    assert digest(CANDIDATE.read_bytes()) == frozen["candidate_sha256"]
    total = 2 * args.pairs
    print(f"Fixed match: {args.pairs} openings, {total} games, {args.visits} visits per origin and destination.", flush=True)
    with ExitStack() as stack:
        ref = Referee()
        stack.callback(ref.close)
        baseline = stack.enter_context(Engine(ORIGINAL, args.visits))
        candidate = stack.enter_context(Engine(CANDIDATE, args.visits))
        starts = openings(baseline, ref, args.pairs, args.seed)
        config = (WORK / f"gtp-{args.visits}.cfg").read_text().splitlines()
        save(folder / "protocol.json", dict(pairs=args.pairs, games=total, visits=args.visits, seed=args.seed,
             interval="two-sided 95% Hoeffding on opening-pair means; supplementary pair percentile bootstrap",
             openings=starts, original_sha256=ORIGINAL_SHA, candidate_sha256=frozen["candidate_sha256"],
             engine_sha256=ENGINE_SHA, referee_sha256=digest((ROOT / "public/junglefish/junglefish.wasm").read_bytes()),
             config=[s for s in config if not s.startswith("homeDataDir")]))
        games = []
        start = last = time.monotonic()
        def progress(ply, done=False):
            nonlocal last
            now = time.monotonic()
            if not done and now - last < 5:
                return
            last = now
            elapsed = now - start
            mean_plies = np.mean([g["search_plies"] for g in games]) if games else 100
            fraction = 0 if done else min(.95, ply / max(1, mean_plies))
            completed = len(games) + fraction
            eta = elapsed * (total / completed - 1) if completed else None
            clock = lambda s:str(dt.timedelta(seconds=round(s)))
            print(f"{dt.datetime.now():%H:%M:%S} | Games {len(games):>3}/{total} | Elapsed {clock(elapsed)} | ETA {clock(eta) if eta is not None else 'estimating'} | " +
                  (f"candidate {games[-1]['score']:g}, {games[-1]['reason']}" if done else f"current game +{ply} plies"), flush=True)
        for i, opening in enumerate(starts):
            for leg in range(2):
                red = (i + leg) % 2 == 0
                engines = [candidate, baseline] if red else [baseline, candidate]
                for engine in engines:
                    engine.position(opening["moves"])
                    assert engine.cmd("kata-get-param maxVisits") == str(args.visits)
                state = ref.ask("reset")
                moves = list(opening["moves"])
                for m in moves:
                    state = ref.ask(m)
                assert state["fen"] == opening["fen"]
                while not state["outcome"]:
                    if len(moves) >= 4000:
                        raise RuntimeError("Pilot guard reached; no adjudicated result")
                    turn = len(moves) % 2
                    player, opponent = engines[turn], engines[1 - turn]
                    action = ""
                    for _ in range(2):
                        # Setting this parameter clears the tree; no inherited visits.
                        player.cmd(f"kata-set-param maxVisits {args.visits}")
                        sq = player.cmd(f"genmove {'BW'[turn]}").lower()
                        opponent.cmd(f"play {'BW'[turn]} {sq}")
                        action += sq
                    assert action in state["legal"], (state, action)
                    moves.append(action)
                    state = ref.ask(action)
                    progress(len(moves) - len(opening["moves"]))
                outcome = state["outcome"]
                score = .5 if outcome["winner"] == "draw" else float((outcome["winner"] == "red") == red)
                games.append(dict(pair=i + 1, candidate_color="red" if red else "black", score=score,
                                  moves=moves, search_plies=len(moves) - len(opening["moves"]), **outcome))
                with (folder / "games.jsonl").open("a", encoding="utf8") as f:
                    f.write(json.dumps(games[-1]) + "\n")
                progress(0, done=True)
    result = summary(games, args.seed)
    save(folder / "result.json", result)
    print(json.dumps(result, indent=2), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--pairs", type=int, default=12)
    parser.add_argument("--visits", type=int, default=12)
    parser.add_argument("--seed", type=int, default=20261126)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.pairs < 2 or args.visits < 2:
        parser.error("At least two pairs and two visits are required")
    match(args)
