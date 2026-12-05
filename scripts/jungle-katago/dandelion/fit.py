"""Fit a regularized draw-logit correction in a fixed twelve-channel subspace."""
import gzip
import json

import numpy as np

from engine import CANDIDATE, ORIGINAL, ORIGINAL_SHA, OUT, WORK, digest, save, tensor, write_model
from measure import evaluate


def metrics(rows, oracle, probabilities, old):
    mask = np.array([r["kind"] == "endgame" for r in rows])
    target = np.array([{1:0, -1:1, 0:2}[oracle[r["id"]]["outcome"]] for r in rows if r["kind"] == "endgame"])
    endgames = probabilities[mask]
    delta = np.abs(probabilities[~mask] - old[~mask]).sum(axis=1) / 2
    return dict(n=len(target), exact_nll=float(-np.log(np.maximum(endgames[np.arange(len(target)), target], 1e-12)).mean()),
                correct=int((endgames.argmax(axis=1) == target).sum()),
                false_draws=int(((endgames.argmax(axis=1) == 2) & (target != 2)).sum()),
                actual_draws=int((target == 2).sum()), correct_draws=int(((endgames.argmax(axis=1) == 2) & (target == 2)).sum()),
                mean_control_tv=float(delta.mean()), p95_control_tv=float(np.quantile(delta, .95)))


def main():
    raw = gzip.decompress(ORIGINAL.read_bytes())
    w = tensor(raw, "linear_valuehead", (112, 3)).copy()
    b = tensor(raw, "bias_valuehead", (3,)).copy()
    base = json.loads((OUT / "baseline.json").read_text())
    assert base["sha256"] == ORIGINAL_SHA
    rows = base["rows"]
    oracle = {r["id"]:r for r in json.loads((OUT / "endgames.json").read_text())}
    probs = np.array([[r[k] for k in ("w", "l", "d")] for r in rows])
    train = np.array([r["split"] == "train" for r in rows])
    dev = ~train
    assert all(r["split"] in ("train", "dev") for r in rows)
    exact = np.array([r["kind"] == "endgame" for r in rows])
    channels = np.argsort(-np.abs(w[:, 2] - w[:, :2].mean(axis=1)), kind="stable")[:12]
    # Diagnostic readouts recover two hidden activations per native inference:
    # log(P(win)/P(draw)) = h[i]/32, log(P(loss)/P(draw)) = h[j]/32.
    # The trunk, hidden layer, legal mask, board history and native precision stay identical.
    features = []
    for i in range(0, len(channels), 2):
        probe = WORK / "activation-probe.bin"
        payload = bytearray(raw)
        weights = tensor(payload, "linear_valuehead", (112, 3))
        weights.fill(0)
        weights[channels[i], 0] = weights[channels[i + 1], 1] = 1 / 32
        tensor(payload, "bias_valuehead", (3,)).fill(0)
        probe.write_bytes(payload)
        observations = evaluate(probe, ["train", "dev"])["rows"]
        assert [(r["id"], r["kind"]) for r in observations] == [(r["id"], r["kind"]) for r in rows]
        p = np.array([[r[k] for k in ("w", "l", "d")] for r in observations])
        assert np.min(p) > 0, "Saturated diagnostic logit"
        features.extend((32 * np.log(p[:, :2] / p[:, 2:])).T)
        print(f"Read hidden channels {i + 2}/12", flush=True)
    h = np.stack(features, axis=1)
    mean, std = h[train].mean(axis=0), h[train].std(axis=0)
    x = np.column_stack(((h - mean) / std, np.ones(len(rows))))
    p0 = np.clip(probs[:, 2], 1e-8, 1 - 1e-8)
    logit = np.log(p0 / (1 - p0))
    target = np.array([float(oracle[r["id"]]["outcome"] == 0) if r["kind"] == "endgame" else r["d"] for r in rows])
    # Equal total contribution per group before applying the control multiplier.
    weights = train * np.where(exact, 1 / sum(train & exact), 4 / sum(train & ~exact))
    theta = np.zeros(x.shape[1])
    ridge = .02
    for _ in range(20):
        p = 1 / (1 + np.exp(-np.clip(logit + x @ theta, -40, 40)))
        gradient = x.T @ (weights * (p - target)) + ridge * theta
        hessian = (x.T * (weights * p * (1 - p))) @ x + ridge * np.eye(len(theta))
        step = np.linalg.solve(hessian, gradient)
        theta -= step
        if max(abs(step)) < 1e-10:
            break
    dw = np.zeros(112)
    dw[channels] = theta[:-1] / std
    db = theta[-1] - mean @ dw[channels]
    results = []
    for size in (0, .25, .5, 1):
        estimate = probs.copy()
        estimate[:, 2] *= np.exp(size * (x @ theta))
        estimate /= estimate.sum(axis=1, keepdims=True)
        results.append(dict(size=size, **metrics([r for r in rows if r["split"] == "dev"], oracle, estimate[dev], probs[dev])))
    eligible = [r for r in results if r["mean_control_tv"] <= .01 and r["p95_control_tv"] <= .04]
    best = min(eligible, key=lambda r:r["exact_nll"])
    assert best["size"] > 0, f"No improvement within control limits: {results}"
    w[:, 2] += best["size"] * dw
    b[2] += best["size"] * db
    payload_sha = write_model(CANDIDATE, w, b)
    freeze = dict(candidate_sha256=digest(CANDIDATE.read_bytes()), payload_sha256=payload_sha, original_sha256=ORIGINAL_SHA,
                  channels=channels.tolist(), ridge=ridge, control_weight=4, thresholds=dict(mean_tv=.01, p95_tv=.04),
                  development=results, selected=best["size"], draw_weight_delta=(best["size"] * dw[channels]).tolist(),
                  draw_bias_delta=best["size"] * db, training_positions=int(sum(train & exact)), sources={
                      f:digest((OUT / f).read_bytes()) for f in ("baseline.json","positions.json","endgames.json")})
    save(OUT / "freeze.json", freeze)
    print(json.dumps(freeze, indent=2), flush=True)


if __name__ == "__main__":
    main()
