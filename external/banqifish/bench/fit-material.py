"""Fit the classical material and development terms from public referee positions.

Run with Python 3 and NumPy. Both seats of a deal belong to the same split.
The deployed search uses rounded integer coefficients and needs no Python.
"""
import json
import sys

import numpy as np


ROLES = "KABRNCP"


def takes(piece, target):
    if piece == "C":
        return True
    if piece == "P":
        return target in "PK"
    return ROLES.index(piece) <= ROLES.index(target) and (piece, target) != ("K", "P")


LATTICE = np.array([[takes(p, t) for t in ROLES] for p in ROLES], dtype=float)


def features(fen):
    layout, _, _, _, _, _, bag = fen.split()
    board = np.array([[layout.count(r) for r in alphabet] for alphabet in (ROLES, ROLES.lower())])
    live = board + [[bag.count(r) for r in alphabet] for alphabet in (ROLES, ROLES.lower())]
    enemy = live[::-1]
    hunters, prey = enemy @ LATTICE, enemy @ LATTICE.T
    sparse = max(0, 16 - live.sum()) / 16
    groups = [
        live, live / (1 + hunters), live * (prey == 0), live * sparse,
        board * (layout.count("*") / 32), live * (hunters == 0),
    ]
    pawn_king = live[:, 6] * enemy[:, 0]
    return np.concatenate([g[0] - g[1] for g in groups] + [[pawn_king[0] - pawn_king[1]]])


def loss(y, logits):
    return np.mean(np.logaddexp(0, logits) - y * logits)


def fit(x, y):
    weights = np.zeros(x.shape[1])
    penalty = 12 * np.eye(len(weights))
    for _ in range(12):
        p = 1 / (1 + np.exp(-x @ weights))
        grad = x.T @ (p - y) + penalty @ weights
        hessian = x.T @ ((p * (1 - p))[:, None] * x) + penalty
        step = np.linalg.solve(hessian, grad)
        weights -= step
        if np.max(np.abs(step)) < 1e-7:
            break
    return weights


def main(paths):
    xs, ys, training = [], [], []
    deals = set()
    for path in paths:
        with open(path, encoding="utf-8") as stream:
            for line in stream:
                game = json.loads(line)
                deals.add(game["seed"])
                for fen in game["positions"]:
                    first = game["result"]
                    red = fen.split()[3] == "r"
                    result = 0.5 if first == "1/2-1/2" else float((first == "1-0") == red)
                    xs.append(features(fen))
                    ys.append(result)
                    training.append(game["seed"] % 5 != 0)
    x, y, train = np.array(xs), np.array(ys), np.array(training)
    weights = fit(x[train], y[train])
    simple = fit(x[train, :7], y[train])
    print(json.dumps({
        "deals": len(deals), "trainingPositions": int(train.sum()), "validationPositions": int((~train).sum()),
        "materialOnlyLogLoss": loss(y[~train], x[~train, :7] @ simple),
        "modelLogLoss": loss(y[~train], x[~train] @ weights),
        "coefficients": np.rint(weights * 400).astype(int).tolist(),
    }, indent=2))


if __name__ == "__main__":
    main(sys.argv[1:])
