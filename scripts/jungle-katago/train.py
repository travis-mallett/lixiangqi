"""Synchronous KataGomo Animal Chess training on one Windows GPU."""

import argparse
import contextlib
import gzip
import hashlib
import json
import msvcrt
import os
from pathlib import Path
import queue
import re
import shutil
import signal
import subprocess
import sys
import threading
import time
import uuid


HERE = Path(__file__).resolve().parent
MODEL = "b10c384nbt-bng-mish-bnh"
SMOKE_MODEL = "b6c96-bng-mish-bnh"
PROGRESS_INTERVAL = 5
FIRST_LAUNCHER = "8699ae53a7e8c645026e2e3a34e0790be29eab6c653beaac87506529fb106172"


def say(label, message):
    print(f"{time.strftime('%H:%M:%S')}  {label:<11} {message}", flush=True)


def sha(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def atomic_json(path, payload):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)


@contextlib.contextmanager
def lock_run(directory):
    with (directory / ".run.lock").open("a+b") as lock:
        if lock.tell() == 0:
            lock.write(b"\0")
            lock.flush()
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError as error:
            raise RuntimeError(f"Another trainer is using {directory}") from error
        yield


def run_stage(label, args, log_path, env, summarize):
    say(label, f"Starting  |  log {log_path.name}")
    lines = queue.Queue()
    started = last_report = time.monotonic()
    latest = "Waiting for first progress update"
    with log_path.open("a", encoding="utf-8", buffering=1) as log:
        log.write("\n> " + subprocess.list2cmdline([str(arg) for arg in args]) + "\n")
        with subprocess.Popen(
            args, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace",
            creationflags=subprocess.CREATE_NEW_PROCESS_GROUP,
        ) as process:
            def drain():
                for line in process.stdout:
                    lines.put(line)
                lines.put(None)

            reader = threading.Thread(target=drain, daemon=True)
            reader.start()
            try:
                while True:
                    try:
                        line = lines.get(timeout=0.25)
                    except queue.Empty:
                        line = ""
                    if line is None:
                        break
                    if line:
                        log.write(line)
                        latest = summarize(line.strip()) or latest
                    now = time.monotonic()
                    if now - last_report >= PROGRESS_INTERVAL:
                        say(label, f"{int(now - started):>5}s  |  {latest}")
                        last_report = now
                code = process.wait()
            except KeyboardInterrupt:
                say(label, "Stopping the active stage. Completed stages are saved.")
                try:
                    process.send_signal(signal.CTRL_BREAK_EVENT)
                    process.wait(timeout=15)
                except (OSError, subprocess.TimeoutExpired):
                    process.kill()
                    process.wait()
                raise
    if code:
        error_tail = log_path.read_text(encoding="utf-8").splitlines()[-10:]
        raise RuntimeError(f"{label} exited with code {code}. See {log_path}\n" + "\n".join(error_tail))
    say(label, f"Done in {time.monotonic() - started:.1f}s  |  {latest}")


def selfplay_status(games):
    completed = 0

    def report(line):
        nonlocal completed
        match = re.search(r"Games finished: (\d+)", line)
        if match:
            completed = max(completed, int(match[1]))
            return f"{completed:,}/{games:,} games finished ({completed / games:.0%})"
        if not completed and any(word in line for word in (
            "Loaded latest", "Tuning", "tuning", "Final NN rows", "Starting game", "Using OpenCL"
        )):
            return line.split(": ", 1)[-1] if " | " in line else line
        return None

    return report


def train_status(line):
    match = re.search(r"nsamp: (\d+), p0loss: ([\d.]+), vloss: ([\d.]+), loss: ([\d.]+)", line)
    if match:
        samples, policy, value, total = match.groups()
        return f"{int(samples):,} samples total  |  policy loss {policy}  |  value loss {value}  |  loss {total}"
    if line.startswith(("Using GPU", "Saving checkpoint", "Beginning training", "Finished training")):
        return line
    return None


def shuffle_status(line):
    if line.startswith(("Total rows found", "Finally, using", "Writing", "Number of rows", "Found")):
        return line
    return None


def config_for(path, upstream, install, smoke, threads, visits, gpu, games):
    settings = {}
    for line in upstream.read_text(encoding="utf-8").splitlines():
        line = line.split("#", 1)[0].strip()
        if "=" in line:
            key, value = line.split("=", 1)
            settings[key.strip()] = value.strip()
    for key in ("gpuToUseThread0", "gpuToUseThread1", "gpuToUseThread2", "gpuToUseThread3"):
        settings.pop(key, None)
    settings.update({
        "scoringRules": 0, "drawJudgeRules": "DRAW", "loopRules": "LIXIANGQI",
        "noResultRandRadius": 0, "randomInitPieceProb": 0,
        "allowRectangleProb": 0, "maxMovesPerGame": 4000, "normalAsymmetricPlayoutProb": 0,
        "homeDataDir": (install / "katago-data").as_posix(), "gpuToUse": gpu,
        "numGameThreads": threads, "numNNServerThreadsPerModel": 1,
        "nnMaxBatchSize": min(32, threads), "nnCacheSizePowerOfTwo": 18, "nnMutexPoolSizePowerOfTwo": 14,
        "maxDataQueueSize": 512, "maxRowsPerTrainFile": 512 if smoke else 8192,
        "logGamesEvery": max(1, min(8, games // 12)), "maxVisits": visits,
        "cheapSearchVisits": min(150, max(2, visits // 2)), "reducedVisitsMin": min(40, visits),
    })
    if smoke:
        settings.update({"cheapSearchProb": 0, "reduceVisits": "false", "policyInitAvgMoveNum": 2})
    path.write_text("\n".join(f"{key} = {value}" for key, value in settings.items()) + "\n", encoding="utf-8")


def shuffle(split, output, attempt, batches, data_dirs, smoke, batch):
    source = batches / "shuffle.py"
    limits = (0, 1) if smoke else ((0, 0.97) if split == "train" else (0.97, 1))
    return [sys.executable, "-u", source, *data_dirs, "-out-dir", output / split,
            "-out-tmp-dir", attempt / f"tmp-{split}", "-output-npz", "-batch-size", str(batch),
            "-num-processes", "2" if smoke else "6", "-approx-rows-per-out-file", "256" if smoke else "12800",
            "-min-rows", str(batch if smoke else 2048), "-keep-target-rows", "2048" if smoke else "1000000",
            "-expand-window-per-row", "0.2", "-taper-window-exponent", "0.8",
            "-only-include-md5-path-prop-lbound", str(limits[0]),
            "-only-include-md5-path-prop-ubound", str(limits[1])]


def train_round(args, settings, root, round_number, engine, upstream, env, smoke):
    import numpy as np

    round_dir = root / "rounds" / f"{round_number:05d}"
    round_dir.mkdir(parents=True, exist_ok=True)
    batches = upstream / "trainsgd"
    models = root / "models"
    model_name = f"lixiangqi-jungle-{round_number:05d}"
    model_dir = models / model_name
    published = model_dir / "model.bin.gz"
    if published.is_file():
        say("Round", f"{round_number:,} already exported  |  {published.name}")
        return

    say("Round", f"{round_number:,}  |  {settings['games']:,} games  |  {settings['visits']} visits per full search")
    attempt = round_dir / ("attempt-" + uuid.uuid4().hex[:8])
    attempt.mkdir()
    config = round_dir / "selfplay.cfg"
    config_for(config, upstream / "selfplay.cfg", args.install, smoke, settings["threads"],
               settings["visits"], args.gpu, settings["games"])
    selfplay = round_dir / "selfplay"
    if not selfplay.exists():
        generate = attempt / "selfplay"
        generate.mkdir()
        run_stage("Self-play", [engine, "selfplay", "-config", config, "-models-dir", models,
                               "-output-dir", generate, "-max-games-total", str(settings["games"])],
                  round_dir / "selfplay.log", env, selfplay_status(settings["games"]))
        if not any(generate.rglob("*.npz")):
            raise RuntimeError("Self-play completed without writing a training shard")
        generate.replace(selfplay)

    data = round_dir / "shuffled"
    if not data.exists():
        output = attempt / "shuffled"
        output.mkdir()
        recent = range(max(1, round_number - 15), round_number + 1)
        data_dirs = [root / "rounds" / f"{index:05d}" / "selfplay" for index in recent]
        for split in (["train"] if smoke else ["train", "val"]):
            (attempt / f"tmp-{split}").mkdir()
            run_stage(f"Shuffle {split}", shuffle(split, output, attempt, batches, data_dirs,
                                                smoke, settings["batch"]),
                      round_dir / f"shuffle-{split}.log", env, shuffle_status)
        if not any((output / "train").glob("*.npz")):
            raise RuntimeError("Shuffling produced no complete batches. Check the shuffle log for available rows.")
        output.replace(data)

    checkpoint = round_dir / "training" / "checkpoint.ckpt"
    if not checkpoint.exists():
        samples = 0
        for file in (data / "train").glob("*.npz"):
            with np.load(file) as shard:
                samples += shard["globalInputNC"].shape[0]
        # The upstream lookahead optimizer retains updates only after a complete six-batch group.
        group_size = 6 * settings["batch"]
        samples = min(samples, settings["samples"]) // group_size * group_size
        if samples < group_size:
            raise RuntimeError(f"Training needs at least {group_size:,} shuffled rows for one optimizer update group")
        checkpoint.parent.mkdir(exist_ok=True)
        train_args = [sys.executable, "-u", batches / "train.py", "-traindir", checkpoint.parent,
                      "-datadir", data, "-pos-len", "9", "-batch-size", str(settings["batch"]),
                      "-model-kind", settings["model"], "-exportprefix", model_name, "-no-export",
                      "-max-epochs-this-instance", "1", "-samples-per-epoch", str(samples),
                      "-lr-scale", "2.0", "-soft-policy-weight-scale", "8.0", "-lookahead-alpha", "0.5",
                      "-lookahead-k", "6", "-value-loss-scale", "0.6", "-td-value-loss-scales", "0.6,0.6,0.6",
                      "-swa-scale", "4.0", "-swa-period-samples", str(min(50000, samples)), "-use-fp16",
                      "-randomize-symmetries", "2", "-main-loss-scale", "0.2", "-intermediate-loss-scale", "0.8",
                      "-multi-gpus", str(args.gpu)]
        if round_number > 1:
            previous = root / "rounds" / f"{round_number - 1:05d}" / "training" / "checkpoint.ckpt"
            train_args.extend(["-initial-checkpoint", previous])
        say("Training", f"{samples:,} target samples  |  batch {settings['batch']}")
        run_stage("Training", train_args, round_dir / "training.log", env, train_status)
        if not checkpoint.is_file():
            raise RuntimeError("Training exited without saving a checkpoint")

    export = attempt / "export"
    run_stage("Export", [sys.executable, "-u", batches / "export_model_pytorch.py", "-checkpoint", checkpoint,
                         "-export-dir", export, "-model-name", model_name, "-filename-prefix", "model", "-use-swa"],
              round_dir / "export.log", env,
              lambda line: line if line.startswith(("Writing SWA", "Exported at")) else None)
    raw_model = export / "model.bin"
    with raw_model.open("rb") as raw, (export / published.name).open("wb") as packed:
        with gzip.GzipFile(filename="", fileobj=packed, mode="wb", mtime=0) as compressed:
            shutil.copyfileobj(raw, compressed)
    raw_model.unlink()
    export.replace(model_dir)
    say("Model", f"{published.stat().st_size / 1024**2:.1f} MiB  |  {published}")


def setup(args):
    engine = args.install / "build-opencl" / "katago.exe"
    if not (engine.parent / "provenance.json").is_file():
        raise RuntimeError("Build provenance is missing. Run Build-JungleKataGo.ps1 first")
    provenance = json.loads((engine.parent / "provenance.json").read_text(encoding="utf-8"))
    if provenance["engineSha256"] != sha(engine) or provenance["patchSha256"] != sha(HERE / "katagomo.patch"):
        raise RuntimeError("Engine or patch changed. Run Build-JungleKataGo.ps1 to rebuild and verify the engine")
    upstream = args.source / "scripts" / "animalchess3"
    if not (upstream / "trainsgd" / "train.py").is_file():
        raise RuntimeError(f"Pinned KataGomo Animal Chess trainer is missing at {upstream}")
    training_sources = {path.name: sha(path) for path in sorted((upstream / "trainsgd").glob("*.py"))}
    training_sources["selfplay.cfg"] = sha(upstream / "selfplay.cfg")
    if provenance.get("trainingSources") != training_sources:
        raise RuntimeError("The trainer sources changed. Run Build-JungleKataGo.ps1 with the pinned sources")
    env = os.environ.copy()
    toolchain_bin = args.install / "jungle-training-deps" / "msys64" / "ucrt64" / "bin"
    env["PATH"] = str(toolchain_bin) + os.pathsep + env["PATH"]
    env["PYTHONUTF8"] = "1"
    subprocess.run([engine, "lixiangqi-rules-test"], env=env, check=True)
    # Probe CUDA in a separate process so the launcher holds no VRAM during self-play.
    gpu_probe = """
import json, sys
import numpy, packaging, torch
gpu = int(sys.argv[1])
if not torch.cuda.is_available() or gpu >= torch.cuda.device_count():
    sys.exit(f"GPU {gpu} is unavailable to PyTorch {torch.__version__}")
torch.zeros((1,), device=f"cuda:{gpu}").add_(1).cpu()
device = torch.cuda.get_device_properties(gpu)
print(json.dumps(dict(gpuName=device.name, gpuGiB=device.total_memory / 1024**3,
                      pytorch=torch.__version__, numpy=numpy.__version__, packaging=packaging.__version__)))
"""
    probe = subprocess.run([sys.executable, "-c", gpu_probe, str(args.gpu)], env=env, text=True,
                           stdout=subprocess.PIPE, check=True)
    device = json.loads(probe.stdout)
    say("GPU", f"{device['gpuName']}  |  {device['gpuGiB']:.1f} GiB  |  Torch {device['pytorch']}  |  NumPy {device['numpy']}")
    return engine, upstream, env, {**provenance, **device}


def evaluate_round(root, round_number, engine, env, games=16):
    if round_number == 1:
        say("Strength", "Round 1 establishes the fixed baseline for later checkpoints.")
        return
    round_dir = root / "rounds" / f"{round_number:05d}"
    result_file = round_dir / "strength.json"
    if result_file.exists():
        return
    scratch = round_dir / ("strength-" + uuid.uuid4().hex[:8])
    scratch.mkdir()
    config = scratch / "match.cfg"
    settings = (round_dir / "selfplay.cfg").read_text(encoding="utf-8")
    overrides = {
        "numBots": 2, "botName0": "Candidate", "botName1": "Round1",
        "nnModelFile0": (root / "models" / f"lixiangqi-jungle-{round_number:05d}" / "model.bin.gz").as_posix(),
        "nnModelFile1": (root / "models" / "lixiangqi-jungle-00001" / "model.bin.gz").as_posix(),
        "numGamesTotal": games, "numGameThreads": min(games, 8), "nnMaxBatchSize": min(games, 8),
        "maxVisits": 64, "allowResignation": "false", "resignThreshold": -0.99,
        "resignConsecTurns": 5, "rootNoiseEnabled": "false", "chosenMoveTemperature": 0.1,
        "chosenMoveTemperatureEarly": 1.0, "initGamesWithPolicy": "false",
    }
    settings = "\n".join(line for line in settings.splitlines() if line.partition("=")[0].strip() not in overrides)
    config.write_text(settings + "\n" + "\n".join(f"{k} = {v}" for k, v in overrides.items()), encoding="utf-8")
    say("Strength", f"Round {round_number} vs round 1  |  {games} games, alternating colors  |  64 visits per search")
    run_stage("Strength", [engine, "match", "-config", config, "-sgf-output-dir", scratch / "games"],
              round_dir / "strength.log", env,
              lambda line: line if any(word in line for word in ("Started ", "Tuning", "neural net", "Avg move time")) else None)
    wins = draws = losses = 0
    for file in (scratch / "games").glob("*.sgfs"):
        for record in file.read_text(encoding="utf-8").splitlines():
            outcome = re.search(r"\bRE\[(0|[BW]\+)\]", record)
            if outcome is None or "loopruleLIXIANGQImm0mc100" not in record:
                raise RuntimeError("Strength match wrote an unrecognized result or ruleset")
            if outcome[1] == "0":
                draws += 1
            elif f"P{outcome[1][0]}[Candidate]" in record:
                wins += 1
            else:
                losses += 1
    if wins + draws + losses != games:
        raise RuntimeError(f"Strength match produced {wins + draws + losses} of {games} expected results")
    score = (wins + draws / 2) / games
    atomic_json(result_file, dict(round=round_number, baseline=1, visits=64, wins=wins, draws=draws,
                                  losses=losses, score=score))
    previous = root / "rounds" / f"{round_number - 1:05d}" / "strength.json"
    previous_score = json.loads(previous.read_text(encoding="utf-8"))["score"] if previous.exists() else None
    if round_number == 2:
        previous_score = 0.5
    delta = f"{100 * (score - previous_score):+.1f} percentage points" if previous_score is not None else "no prior score"
    say("Strength", f"{wins}W {draws}D {losses}L  |  {score:.1%} vs round 1  |  {delta}  |  small sample")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["check", "smoke", "train"])
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--install", type=Path, required=True)
    parser.add_argument("--run-directory", type=Path)
    for option in ("rounds", "games", "samples", "batch", "threads", "visits"):
        parser.add_argument(f"--{option}", type=int)
    parser.add_argument("--gpu", type=int, default=0)
    args = parser.parse_args()
    smoke = args.mode == "smoke"
    if smoke and any(getattr(args, option) is not None for option in ("rounds", "games", "samples", "batch", "threads", "visits")):
        parser.error("Smoke has fixed, bounded settings. Use Train for a custom run.")

    print("\n  LiXiangQi Jungle Chess  |  KataGo self-play and training\n", flush=True)
    engine, upstream, env, provenance = setup(args)
    if args.mode == "check":
        say("Ready", "Environment check passed. Smoke and Train are explicit modes.")
        return
    settings = dict(model=SMOKE_MODEL, games=12, samples=96, batch=8, threads=4, visits=12) if smoke else dict(
        model=MODEL, games=args.games or 1000, samples=args.samples or 49920,
        batch=args.batch or 32, threads=args.threads or 48, visits=args.visits or 400,
    )
    if settings["visits"] < 4 or settings["samples"] < 6 * settings["batch"]:
        parser.error("Use at least 4 visits and a sample budget of at least six batches.")
    if smoke:
        root = args.run_directory or args.install / "smoke" / (time.strftime("%Y%m%d-%H%M%S") + "-" + uuid.uuid4().hex[:6])
    else:
        root = args.run_directory or args.install / "runs" / "jungle-v1"
    root.mkdir(parents=True, exist_ok=True)
    rounds = 2 if smoke else args.rounds or 1
    if rounds < 1:
        parser.error("Round count must be positive.")
    say("Directory", str(root))
    with lock_run(root):
        manifest = root / "run.json"
        identity = {"mode": args.mode, "settings": settings, "gpu": args.gpu, "sources": provenance,
                    "launcherSha256": sha(Path(__file__))}
        models = root / "models"
        if manifest.exists():
            saved = json.loads(manifest.read_text(encoding="utf-8"))
            if saved == {**identity, "launcherSha256": FIRST_LAUNCHER}:
                atomic_json(manifest, identity)
            elif saved != identity:
                raise RuntimeError("This run directory belongs to different settings or sources. Use the original settings or a new directory.")
        else:
            if any(path.name != ".run.lock" for path in root.iterdir()):
                raise RuntimeError("New run directory must be empty so training starts from our own random weights")
            atomic_json(manifest, identity)
        models.mkdir(exist_ok=True)
        index = 1
        while (models / f"lixiangqi-jungle-{index:05d}" / "model.bin.gz").is_file():
            index += 1
        if smoke:
            rounds = max(0, 3 - index)
        say("Run", f"{args.mode.upper()}  |  {rounds} round(s) this invocation  |  {settings['model']}")
        for round_number in range(index, index + rounds):
            train_round(args, settings, root, round_number, engine, upstream, env, smoke)
            if not smoke:
                try:
                    evaluate_round(root, round_number, engine, env)
                except (OSError, RuntimeError) as error:
                    say("Strength", f"Result unavailable. Training checkpoint saved. {error}")
        say("Complete", f"{rounds} round(s) finished  |  models in {models}")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        say("Paused", "Rerun the same command to resume the saved work.")
        sys.exit(130)
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError) as error:
        say("Error", str(error))
        sys.exit(1)
