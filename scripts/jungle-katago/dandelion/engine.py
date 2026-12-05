"""Pinned Dandelion v4 binary tensors and the LiXiangQi KataGomo GTP interface."""
import gzip
import hashlib
import json
import os
import subprocess
from pathlib import Path

import numpy as np


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
WORK = ROOT / ".tools/dandelion-pilot"
OUT = ROOT / "artifacts/dandelion4-pilot"
INSTALL = Path(os.environ.get("JUNGLE_INSTALL", Path.home() / "AppData/Local/LiXiangQi/JungleTraining"))
ARCHIVE = Path(os.environ.get("DANDELION_ZIP", ROOT / ".tools/katagomo-animal2025/dandelion4.zip"))
ORIGINAL = WORK / "original.bin.gz"
CANDIDATE = OUT / "dandelion4-lixiangqi-pilot.bin.gz"
ARCHIVE_SHA = "1ca0a0c0916819ebad47ae14c5e17807d59fc60665710110a970ddb7c55e23ab"
ORIGINAL_SHA = "8cb07eff56893f1d93115cbbc7925a0f97c80343af5bd6022812f07eee6b2b20"
ENGINE = INSTALL / "build-opencl/katago.exe"
ENGINE_SHA = "382f03c12cd88e1d0874128fe6c81b78cfd67a2037375d962effe55496bc4d66"
RULES = dict(scoring="0", drawjudge="DRAW", looprule="LIXIANGQI", mm=0, mc=100)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def save(path, data):
    path.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n", encoding="utf8")


def tensor(payload, name, shape):
    header = ("\nmodel.value_head." + name + "\n" + "\n".join(map(str, shape)) + "\n@BIN@").encode()
    if payload.count(header) != 1:
        raise ValueError(f"Unexpected Dandelion tensor {name}")
    start = payload.index(header) + len(header)
    count = int(np.prod(shape))
    assert payload[start + count * 4] == 10
    return np.frombuffer(payload, dtype="<f4", count=count, offset=start).reshape(shape)


def write_model(path, weights, bias):
    packed = ORIGINAL.read_bytes()
    assert digest(packed) == ORIGINAL_SHA
    raw = bytearray(gzip.decompress(packed))
    tensor(raw, "linear_valuehead", (112, 3))[:] = weights
    tensor(raw, "bias_valuehead", (3,))[:] = bias
    data = gzip.compress(raw, compresslevel=6, mtime=0)
    if path.resolve() == ORIGINAL.resolve():
        raise ValueError("The release model is read-only")
    path.write_bytes(data)
    return digest(raw)


class Engine:
    def __init__(self, model, visits=12):
        WORK.mkdir(exist_ok=True, parents=True)
        config = WORK / f"gtp-{visits}.cfg"
        settings = dict(
            numSearchThreads=1, nnMaxBatchSize=1, nnCacheSizePowerOfTwo=15,
            nnMutexPoolSizePowerOfTwo=12, gpuToUse=0, nnForcedSymmetry=0,
            defaultBoardXSize=7, defaultBoardYSize=9, maxBoardSizeForNNBuffer=9, requireMaxBoardSize="false",
            logAllGTPCommunication="false", logSearchInfo="false", ponderingEnabled="false",
            reportAnalysisWinratesAs="SIDETOMOVE", maxVisits=visits, rootNoiseEnabled="false",
            searchFactorWhenWinning=1, chosenMoveTemperature=0, chosenMoveTemperatureEarly=0,
            searchRandSeed="dandelion4-pilot", nnRandSeed="dandelion4-pilot",
            rules=json.dumps(RULES, separators=(",", ":")), homeDataDir=WORK.as_posix(),
        )
        config.write_text("".join(f"{k} = {v}\n" for k, v in settings.items()), encoding="utf8")
        env = os.environ.copy()
        env["PATH"] = str(INSTALL / "jungle-training-deps/msys64/ucrt64/bin") + os.pathsep + env["PATH"]
        self.log = (WORK / (model.stem + ".log")).open("w", encoding="utf8")
        self.p = subprocess.Popen([ENGINE, "gtp", "-model", model, "-config", config], cwd=WORK,
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=self.log,
                                  text=True, encoding="utf8", env=env)
        try:
            rules = json.loads(self.cmd("kata-get-rules"))
            # KataGomo's JSON reporter emits the integer enum for the loop rule.
            assert rules == {**RULES, "looprule": 5}, rules
        except BaseException:
            self.close()
            raise

    def cmd(self, command):
        self.p.stdin.write(command + "\n")
        self.p.stdin.flush()
        lines = []
        while True:
            line = self.p.stdout.readline()
            if not line:
                self.log.flush()
                raise RuntimeError(f"GTP exited during {command}: {Path(self.log.name).read_text(errors='replace')[-1500:]}")
            if line.strip() == "" and lines:
                break
            if line.strip():
                lines.append(line.rstrip())
        reply = "\n".join(lines)
        if not reply.startswith("="):
            raise RuntimeError(f"{command}: {reply}")
        return reply[1:].strip()

    def position(self, moves):
        self.cmd("clear_board")
        for i, move in enumerate(moves):
            color = "BW"[i % 2]
            self.cmd(f"play {color} {move[:2]}")
            self.cmd(f"play {color} {move[2:]}")

    def raw(self):
        return self.cmd("kata-raw-nn 0")

    def close(self):
        if self.p.poll() is None:
            self.p.stdin.close()
            try:
                self.p.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.p.kill()
                self.p.wait()
        self.log.close()

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()
