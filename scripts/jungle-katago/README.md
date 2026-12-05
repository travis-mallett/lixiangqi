# Train a LiXiangQi Jungle Chess network

This Windows workflow trains a new Jungle Chess network from random self-play. It uses the Animal Chess version of KataGomo, a fork of KataGo. The native engine runs self-play and records positions, PyTorch learns the policy and value targets, and the exporter writes a KataGo `model.bin.gz`. The next round uses that export for search. JungleFish is the comparison baseline for a future release.

## Run on the prepared workstation

From the LiXiangQi repository root in PowerShell:

```powershell
.\scripts\jungle-katago\Train-JungleKataGo.ps1 -Mode Check
.\scripts\jungle-katago\Train-JungleKataGo.ps1 -Mode Smoke
.\scripts\jungle-katago\Train-JungleKataGo.ps1 -Mode Train -Rounds 1
```

`Check` is the default. It verifies the engine fingerprint, rules and CUDA access. `Smoke` runs at most two rounds of 12 games with a small network, including self-play using the first export. It stores each new smoke run separately. `Train` starts the full-size `b10c384nbt-bng-mish-bnh` network. It defaults to one round per invocation. Use `-Rounds 5` to run five successive rounds. Each completed round follows the latest network and retains its checkpoint for the next round. The first round starts with an empty models directory.

The normal run directory is `$env:LOCALAPPDATA\LiXiangQi\JungleTraining\runs\jungle-v1`. Use `-RunDirectory` to put it on a local SSD with room for data and checkpoints. PowerShell prints timestamped updates every five seconds during active stages. The round folders contain raw logs, self-play records, shuffled datasets and PyTorch checkpoints. The `models` directory contains the engine-ready exports. First inference with a new network size can spend several minutes tuning OpenCL. The log reports that stage separately from game completion.

Press **Ctrl+C** to pause and rerun with the same options and directory. Completed stages are reused. An interrupted self-play or shuffle stage generates a fresh attempt and retains partial artifacts for inspection. Training checkpoints and published weights appear only after their writes complete. To resume a particular smoke run, pass its printed directory with `-Mode Smoke -RunDirectory`. Change the output directory when starting a run with different sources or settings. Keep the run directories private if their logs contain local paths you do not want to publish.

The initial settings are sized for an RTX 4070 Laptop GPU with 8 GiB. Each round generates 1,000 games, uses 48 concurrent self-play games with up to 32 batched evaluations, and trains up to roughly 50,000 samples at batch size 32. `-GamesPerRound`, `-GameThreads`, `-BatchSize`, `-SamplesPerRound`, and `-Visits` override those settings for a new run. OpenCL and PyTorch run in sequence to share VRAM. The optimizer consumes complete shuffled shards and keeps updates in six-batch lookahead groups, so the actual sample count can differ slightly from the target shown. Retained self-play and per-round checkpoints add up over time. The shuffler revisits the latest 16 rounds and retains up to about one million rows in each train/validation shuffle before splitting. The first full-size round can establish a local time and disk baseline before a longer run.

## Method and rules

Starting in round 2, each full-size export plays 16 games against the fixed round 1 network, with eight games on each side and 64 visits per search decision for both engines. The terminal reports wins, draws, losses, score with draws worth half a point, and the change in percentage points from the previous round's score when available. The first comparison uses 50% as its reference. Results are saved in `rounds/<round>/strength.json`, with the match log and SGFs beside it. This is a small progress check from the standard starting position with temperature-based move selection. Use larger matches with paired openings for release decisions. A failed match is reported separately and the training checkpoint remains usable.

Mistboard reports a score of 70.5% against its Misty bot over 200 games using Kouza’s Dandelion 4 network in hzyhhzy’s AnimalChess2025 engine. This is the reference result. The source tree also includes an earlier Animal Chess recipe with 400 visits, cheaper unlabelled searches on most turns, SGD, lookahead, stochastic weight averaging, high-temperature policy openings and a 10-block, 384-channel network. The included recipe describes Animal Chess V3. The exact training history and compute budget for Kouza’s Dandelion 4 weights are unverified. This workflow uses the published recipe as the starting point and generates its own weights. [Mistboard’s match report](https://mistboard.com/blog/katago-jungle) · [Animal Chess training script](https://github.com/hzyhhzy/KataGomo/blob/f7743af9e29bdc27c1dcef17e42086edf07cb076/scripts/animalchess3/run_train.sh)

The upstream trainer mixes Dandelion rules, move limits and randomized piece placements. This run uses the LiXiangQi starting layout with policy-generated legal openings. It fixes capture rules at the riverbanks and traps, requires a legal destination when picking an animal, ends games on den entry, elimination or immobilization, and draws at three occurrences of the same board and side to move or 100 quiet plies. The rules test uses the website’s depth-one through depth-three opening counts of 24, 576 and 12,240 and checks representative capture and game-ending cases. The engine’s SGFs number rows from the top of the board. Its GTP protocol expresses an action in two stages, selecting the animal and then its destination. [Website rules](../../modules/xiangqi/src/main/JungleRules.scala) · [Website rule tests](../../modules/xiangqi/src/test/JungleTest.scala)

Mistboard mirrors the initial files relative to LiXiangQi. Its implementation also lets trapped attackers capture by their ordinary rank and uses a 200-ply quiet limit. Its public guide says 100. For LiXiangQi the original rules proposal records the opening, the rank-zero convention at the attacker’s origin, and the 100-ply limit as a choice for bounded online games. [LiXiangQi rules proposal](../../artifacts/dou-shou-qi-board/preparation/proposal.md) · [Mistboard rules implementation](https://github.com/brianhliou/mistboard/blob/main/packages/game/src/variants-jungle.ts) · [Mistboard rules guide](https://mistboard.com/rules/jungle)

To replay the moves and outcomes from a completed run independently through the shipping JungleFish WebAssembly rules, pass the run directory:

```powershell
node scripts/jungle-katago/verify-selfplay.mjs "$env:LOCALAPPDATA\LiXiangQi\JungleTraining\runs\jungle-v1"
```

The training loop follows KataGo’s synchronous single-machine pipeline. It adopts every completed export for subsequent self-play. Production promotion requires its own strength and latency evaluation. Each complete export can be used as a pinned candidate, with full ancestor history and the website rules adjudicating play. Compare it with the shipping JungleFish at the same wall-clock budget over held-out openings in both colors. Record wins, draws, losses, paired-opening score intervals, illegal moves, and median and tail latency. The website also needs a runtime choice for browser analysis because its current engine runs locally in Wasm and this exercise builds a native OpenCL executable. [KataGo self-play guide](https://github.com/lightvector/KataGo/blob/master/SelfplayTraining.md) · [JungleFish verification](../../external/junglefish/README.md) · [LiXiangQi engine contract](../../doc/LIXIANGQI_ENGINE_BOUNDARY.md)

## Rebuild the environment on Windows

The prepared machine uses CPython 3.13.3, PyTorch 2.7.1 with CUDA 12.8 wheels, NumPy 2.2.6, the NVIDIA driver’s OpenCL runtime, Git and portable MSYS2 UCRT64. For a fresh machine, extract the MSYS2 base archive so `msys64` is under `$env:LOCALAPPDATA\LiXiangQi\JungleTraining\jungle-training-deps`. Update MSYS2 and reopen its shell if it requests a restart. Install the compiler and libraries in that portable installation. [MSYS2 installation](https://www.msys2.org/) · [PyTorch previous releases](https://pytorch.org/get-started/previous-versions/)

```bash
pacman --needed -S mingw-w64-ucrt-x86_64-gcc mingw-w64-ucrt-x86_64-cmake \
  mingw-w64-ucrt-x86_64-ninja mingw-w64-ucrt-x86_64-zlib mingw-w64-ucrt-x86_64-libzip \
  mingw-w64-ucrt-x86_64-opencl-headers mingw-w64-ucrt-x86_64-opencl-icd
```

Then run from PowerShell at the repository root, using a working Python 3.13 interpreter:

```powershell
$trainingInstall = Join-Path $env:LOCALAPPDATA 'LiXiangQi\JungleTraining'
python -m venv (Join-Path $trainingInstall 'python')
if ($LASTEXITCODE -ne 0) { throw 'Training environment setup failed' }
& (Join-Path $trainingInstall 'python\Scripts\python.exe') -m pip install `
  'torch==2.7.1+cu128' 'numpy==2.2.6' 'packaging==25.0' --index-url https://download.pytorch.org/whl/cu128 `
  --extra-index-url https://pypi.org/simple
if ($LASTEXITCODE -ne 0) { throw 'Training dependency installation failed' }
.\scripts\jungle-katago\Build-JungleKataGo.ps1
```

The build clones KataGomo at `f7743af9e29bdc27c1dcef17e42086edf07cb076` into the ignored `.tools/jungle-katago-src` checkout, applies the LiXiangQi patch, compiles OpenCL with libzip, runs the engine’s Jungle rules test, and records its source and binary fingerprints. Both PowerShell scripts accept `-InstallDirectory` and `-SourceDirectory` for portable locations. Distribute the upstream MIT notice and the applicable bundled dependency notices with any future packaged build. [Pinned KataGomo source](https://github.com/hzyhhzy/KataGomo/tree/f7743af9e29bdc27c1dcef17e42086edf07cb076) · [Upstream license and third-party notices](https://github.com/hzyhhzy/KataGomo/blob/f7743af9e29bdc27c1dcef17e42086edf07cb076/LICENSE)
