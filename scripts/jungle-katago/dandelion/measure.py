"""Measure the deployed OpenCL outputs on replayed, independently labelled positions."""
import argparse
import json
import re
import time

from engine import CANDIDATE, ORIGINAL, OUT, Engine, digest, save


def evaluate(model, splits, endgames_only=False):
    rows = []
    cases = [] if endgames_only else json.loads((OUT / "positions.json").read_text())["cases"]
    cases.extend(json.loads((OUT / "endgames.json").read_text()))
    cases = [row for row in cases if row["split"] in splits]
    start = time.monotonic()
    with Engine(model) as engine:
        for i, row in enumerate(cases, 1):
            if "moves" in row:
                engine.position(row["moves"].split())
            else:
                placement, side = row["fen"].split()[:2]
                engine.cmd("setfen " + placement.replace("P", "J").replace("p", "j") + " " + side)
            fen = engine.cmd("getfen").replace("J", "P").replace("j", "p")
            assert fen == " ".join(row["fen"].split()[:2]), (fen, row)
            raw = engine.raw()
            info = {k: float(v) for k, v in re.findall(r"^(\w+) ([0-9.]+)$", raw, re.M)}
            win, loss = info["whiteWin"], info["whiteLoss"]
            if fen.endswith(" w"):
                win, loss = loss, win
            rows.append(dict(id=row["id"], kind=row["kind"], split=row["split"], w=win,
                             l=loss, d=info["noResult"], time=info["varTimeLeft"],
                             error=info["shorttermWinlossError"]))
            if i % 400 == 0 or i == len(cases):
                elapsed = time.monotonic() - start
                print(f"Raw evaluations {i}/{len(cases)} | elapsed {elapsed:.0f}s | ETA {elapsed * (len(cases)/i - 1):.0f}s", flush=True)
    return dict(sha256=digest(model.read_bytes()), rows=rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("stage", choices=["baseline", "heldout"])
    args = parser.parse_args()
    if args.stage == "baseline":
        assert (OUT / "verification.json").is_file()
        report = evaluate(ORIGINAL, ["train", "dev"])
        save(OUT / "baseline.json", report)
        for kind in ("quietDraw", "denLoss"):
            field = "d" if kind == "quietDraw" else "l"
            p = [r[field] for r in report["rows"] if r["kind"] == kind and r["split"] == "train"]
            print(f"{kind}: mean probability of exact outcome {sum(p)/len(p):.3f}; below 50% on {sum(v < .5 for v in p)}/{len(p)}")
    else:
        frozen = json.loads((OUT / "freeze.json").read_text())
        assert digest(CANDIDATE.read_bytes()) == frozen["candidate_sha256"]
        save(OUT / "heldout.json", {k:evaluate(m, ["test"]) for k, m in
                                   (("original", ORIGINAL), ("candidate", CANDIDATE))})
