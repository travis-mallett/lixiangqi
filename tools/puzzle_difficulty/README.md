# Initial Xiangqi puzzle Elo

This offline tool estimates how hard it is to find and complete a supplied Standard Xiangqi solution. It returns **one integer Elo on the approximate Tiantian range**. The inputs to the calculation are the board, side to move and moves. It requires no Pikafish run, training job, application service or database.

The current preview includes a [mixed-training adjustment](REVISION.md) for solving a sequence without hints about its objective. It preserves directly cued recaptures and gives extra weight to independent decisions and immobilization. In a retrospective check, first-attempt success on items below 700 rose from 63% to 83% when regrouping the same attempts. The cutoff now admits fewer items. Ordering improved only slightly and the match to Tiantian's middle range got worse. [The original study](RESEARCH.md) documents the underlying model.

## Score a position

Run from the repository root using Python 3.12 or newer, Java 21 and the repository's staged Standard rules under `target/universal/stage/lib`. As with the existing native rules tools, build the site's `stage` target once if the JARs are missing. On Windows the launcher detects the bundled JDK in `.runtime/jdk-21`. The estimator and Tiantian validation use the Python standard library.

```sh
python -m tools.puzzle_difficulty --fen "2b1ka3/3ra4/n3b4/4p3C/c1n3p2/9/1c2P3P/4B1C1N/4A4/1R2KAB2 w - - 0 1" --solution "i7i10 e8g10 g3g10"
```

This returns `53`. Append `--explain` to see the evidence at each solver turn. The key here gives the only check among 30 legal moves. The opponent has one reply and the solver recaptures to finish. A raw count of 30 choices would give the wrong impression.

```python
from tools.puzzle_difficulty import estimate, estimate_many

fen = "2b1ka3/3ra4/n3b4/4p3C/c1n3p2/9/1c2P3P/4B1C1N/4A4/1R2KAB2 w - - 0 1"
elo = estimate(fen, "i7i10 e8g10 g3g10")
for result in estimate_many(
    [{"id": "example", "fen": fen, "solution": "i7i10 e8g10 g3g10"}]
):
    print(result.id, result.elo)
```

Use six-field FEN with `w` for Red or `b` for Black. Use repository coordinates `a1` through `i10`. The FEN normally describes the solver's turn. If it precedes the opponent's setup move, supply that move separately as `--setup`. Setup, move counters and previous game history add no difficulty.

Supply the entire solution in alternating plies, including automatic replies. The solver moves first. Repeat `--solution` for each accepted line or pass `alternatives=` to the Python function. Include all known solutions when possible. In the original study on 1,913 catalog positions with several winning starts, keeping only the first line changed the estimate by a median of 275 Elo in absolute terms. Keep the published defense order. The first recorded reply at a prefix determines automatic playback. The score averages over accepted solver choices at every reachable turn. Explanations show the first line, with component totals averaged over all reachable paths.

## Score a batch

Prefer a single batch for throughput. Each invocation starts the Java rules bridge once. A file for `--input` contains one JSON object per line. Use exactly one of `solution` or `solutions`. A line can be a space-delimited string or an array of moves.

```jsonl
{"id":"A","fen":"2b1ka3/3ra4/n3b4/4p3C/c1n3p2/9/1c2P3P/4B1C1N/4A4/1R2KAB2 w - - 0 1","solution":"i7i10 e8g10 g3g10"}
{"id":"B","fen":"3aka1r1/9/b3N2c1/p2N4p/9/9/4P2R1/2c6/9/2BAKAB2 b - - 2 17","setup":"c3d3","solutions":[["e8c9"],["e8g9"]]}
```

```sh
python -m tools.puzzle_difficulty --input puzzles.jsonl --output estimates.csv
python -m tools.puzzle_difficulty --input puzzles.jsonl --review --output review.csv
python -m tools.puzzle_difficulty --inventory puzzle-inventory.json --jobs 8 --output inventory-estimates.csv
```

- Default batch output is `id,estimatedElo` in input order. IDs are for joining only and default to one-based row numbers. The launcher strips unrelated fields before invoking the rules.
- `--review` includes the extra work in `continuation` and gives one CSV row per puzzle with first-turn cues, path count, forced or wholly accepted turns, quiet choices and component contributions. `--explain` gives a JSON object per line. An apparent alternative may be a perfectly good move absent from the supplied solution set. The attention weights describe a hypothesis about salience, with no measured solve probability attached.
- `--inventory` reads a local exported array or `{"puzzles":[...]}`. It skips retired rows, verifies `line` against `playback.solutions[0]` and plays the single setup move before evaluation. Neither tags nor `startingCp` specify the task.
- The scorer validates all supplied moves, including off-path defenses. It recognizes an immediate checking mate even if omitted from the list. Supply all known alternatives, including non-checking immobilizations. The caller is responsible for solution correctness, completeness and the intended stopping point. There is no search for a better line or adjudication of prior game history.
- The CLI creates a new output file only after successful scoring. It refuses to replace existing files. Omit `--output` for standard output. No scores are written to any site, player account, rating table or historical record.

## Verify

```sh
python -m unittest tools.puzzle_difficulty.test_difficulty
python -m tools.puzzle_difficulty.validate --output tiantian-validation.csv
python -m tools.puzzle_difficulty.research.benchmark puzzles.jsonl --jobs 4 --runs 3
```

The independent research tools live in `research/`. They never run during scoring. [Reproduction instructions](RESEARCH.md#reproduction) cover the frozen catalog export, game audit, external chess comparison and blinded human study materials.
