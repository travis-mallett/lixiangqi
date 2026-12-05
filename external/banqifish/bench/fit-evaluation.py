"""Refit the sparse classical residual from label-evaluation.mjs output."""
import json
import sys
from pathlib import Path

import numpy as np


RANKS = "KABRNCP"
STOCK = RANKS + RANKS.lower()
NAMES = ("survivor", "reserve", "noPredator", "onePredator", "twoPredators",
         "noPrey", "lateMaterial", "exposure", "mobility", "immobile",
         "trapped", "enemyToMove", "ownTurn")
NEAR = [[t for t in range(32) if abs(s % 4 - t % 4) + abs(s // 4 - t // 4) == 1] for s in range(32)]


def takes(a, b):
    if a == 5:
        return True
    if a == 6:
        return b in (0, 6)
    return a <= b and (a, b) != (0, 6)


def gun_control(board, square):
    controlled = set()
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        x, y = square % 4 + dx, square // 4 + dy
        screen = False
        while 0 <= x < 4 and 0 <= y < 8:
            t = 4 * y + x
            if screen:
                controlled.add(t)
                if board[t] != ".":
                    break
            screen |= board[t] != "."
            x, y = x + dx, y + dy
    return controlled


def features(fen):
    layout, seat, _, army, _, _, bag = fen.split()
    board = "".join("." * int(c) if c.isdigit() else c for c in layout.replace("/", ""))
    stock = [[board.count(c) + bag.count(c) for c in alphabet] for alphabet in (RANKS, RANKS.lower())]
    sparse = max(0, 16 - sum(map(sum, stock)))
    covers = board.count("*")
    turn = int((seat == "w") != (army == "r"))
    terms = np.zeros((14, 7), dtype=int)
    matchups = np.zeros((7, 7), dtype=int)
    for side, alphabet in enumerate((RANKS, RANKS.lower())):
        sign = 1 - 2 * side
        enemy = stock[1 - side]
        enemies = [(s, i % 7) for s, c in enumerate(board)
                   if (i := STOCK.find(c)) >= 0 and i // 7 != side]
        guns = set()
        for s, r in enemies:
            if r == 5:
                guns.update(gun_control(board, s))
        for r, symbol in enumerate(alphabet):
            count = stock[side][r]
            if not count:
                continue
            hunters = sum(n for k, n in enumerate(enemy) if takes(k, r))
            prey = sum(n for k, n in enumerate(enemy) if takes(r, k))
            terms[0, r] += sign * count
            terms[1, r] += sign * max(0, count - 1)
            if hunters <= 2:
                terms[2 + hunters, r] += sign * count
            if not prey:
                terms[5, r] += sign * count
            terms[6, r] += sign * count * sparse
            for k, n in enumerate(enemy):
                if n:
                    matchups[r, k] += sign * count
            danger = guns.copy()
            for s, k in enemies:
                if k != 5 and takes(k, r):
                    danger.update(NEAR[s])
            for s, c in enumerate(board):
                if c != symbol:
                    continue
                safe = sum(board[t] == "." and t not in danger for t in NEAR[s])
                terms[7, r] += sign * covers
                terms[8, r] += sign * safe
                terms[9, r] += sign * (not safe)
                if s in danger:
                    terms[10, r] += sign * (not safe)
                    terms[11 + (turn == side), r] += sign
                # Freedom is fitted jointly as a nuisance term, then omitted
                # from the cheap playing evaluator.
                terms[13, r] += sign * (not any(takes(k, r) for _, k in enemies))
    return np.r_[terms.ravel(), matchups.ravel()]


def sigmoid(z):
    return 1 / (1 + np.exp(-np.clip(z, -30, 30)))


def fit(path):
    games = [json.loads(line) for line in Path(path).read_text().splitlines()]
    deep = {(g["seed"], fen): cp for g in games for fen, _, cp in g["positions"] if cp is not None}
    records, counts = [], []
    for g in games:
        for i, (fen, prior, _) in enumerate(g["positions"]):
            _, _, _, army, quiet, _, _ = fen.split()
            outcome = 0.5 if g["result"] == "1/2-1/2" else float((g["result"] == "1-0") == (army == "r"))
            future = [sigmoid(deep[g["seed"], f] / 400) for f, _, _ in g["positions"][i:i + 8]
                      if (g["seed"], f) in deep]
            target = 0.3 * outcome + 0.7 * np.mean(future) if future else outcome
            records.append((g["seed"], target, outcome, prior, min(1, (38 - int(quiet)) / 30),
                            1 if g["cohort"] else 0.55))
            counts.append(features(fen))
    seeds, target, outcome, prior, clock, reliability = np.array(records).T
    train = seeds.astype(int) % 5 != 0
    x = np.array(counts)
    scale = np.maximum(1, x[train].std(axis=0))
    x = x * clock[:, None] / scale
    bias = prior * clock / 400
    xt, rel = x[train], reliability[train]
    w = np.zeros(x.shape[1])
    for _ in range(12):
        pred = sigmoid(bias[train] + xt @ w)
        grad = xt.T @ (rel * (pred - target[train])) + 180 * w
        hess = xt.T @ ((rel * pred * (1 - pred))[:, None] * xt) + 180 * np.eye(len(w))
        delta = np.linalg.solve(hess, grad)
        w -= delta
        if max(abs(delta)) < 1e-7:
            break
    def loss(logits):
        return np.mean(np.logaddexp(0, logits[~train]) - outcome[~train] * logits[~train])
    print(f"{sum(train)} training and {sum(~train)} validation diagrams. "
          f"Full fitted outcome log loss {loss(bias):.6f} -> {loss(bias + x @ w):.6f}.")
    return np.rint(0.6 * np.rint(400 * 32 * w / scale)).astype(int).reshape(-1, 7)


def header(rows):
    def values(row):
        return ", ".join(map(str, row))
    lines = ['#pragma once', '#include "position.hpp"', '',
             '// Integer residuals in 1/32 of an evaluation point, in KABRNCP order.',
             '// Generated by bench/fit-evaluation.py.']
    for name, row in zip(NAMES, rows):
        lines.append(f'inline constexpr int16_t {name}[Roles] = {{{values(row)}}};')
    lines.append('inline constexpr int16_t opponentRank[Roles][Roles] = {')
    lines.extend('    {' + values(row) + '},' for row in rows[14:])
    return '\n'.join([*lines, '};', ''])


if __name__ == "__main__":
    Path(sys.argv[2]).write_text(header(fit(sys.argv[1])), encoding="utf-8", newline="\n")
