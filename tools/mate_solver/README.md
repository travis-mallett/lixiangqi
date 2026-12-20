# Puzzle mate search and verification

See the [n−1 rebaseline and refutation study](ADJUDICATION.md), the
[earlier measurements](RESULTS.md) and the [playback rules](../../doc/PUZZLE_PLAYBACK.md).

## Where the search runs

The browser and the adult app build Pikafish with the same [puzzle code](../../scripts/pikafish/mate/).
The search runs locally. The runtime has no dependency on these measurement tools or their output.

After a move outside the accepted tree, the **defender moves first**. If the solver has R turns left, a win is a strategy ending in checkmate or stalemate in at most R more solver turns. A single attacking choice suffices at each attacker position. It must work against every legal reply. Different replies can require different moves. The winning line reported to playback need not be the shortest one.

This contract applies to standard Xiangqi under `unrestricted-v1`. There is no 60-move clock or ban on checks or chases. The proof cache uses a board key as an index and compares the actual pieces and side to move. A position that repeats consumes turns. A forced perpetual can prevent a bounded win.

The [solver](../../scripts/pikafish/mate/puzzle_solver.h) tries checking lines first, then admits quiet attacks. It allows an additional non-check at a cost of two search layers. The final layer allows every attack. A restricted success proves a win. Only a completed full search or a conclusive defensive witness can disprove it. Deadline expiry remains unresolved. The short proof and the [Pikafish search](../../scripts/pikafish/mate/puzzle_search.h) share one worker pool and one clock.

For an unrestricted mate deviation the browser asks for one line with `go movetime 2000 puzzlemate R`, followed by all legal root moves. The app sets the equivalent native limits. Both clients deduct elapsed time and reserve twice the initial move latency, up to 200 ms, for the final referee request. R is in 1–48. The first second is the normal display delay. One search keeps its work through that boundary until it finds a qualifying mate, proves a defense or runs out of time. With no solver turns left on a nonterminal board, ordinary search picks the reply for the first second. The move allowance decides the grade.

| From the defender's perspective | What it establishes |
| --- | --- |
| `score mate -N proved` | The bounded solver covered every defense. It returns a longest line in the strategy it found. |
| `score nomate R proved` | One legal defense prevents a solver win within R turns. It makes no claim about a longer win. |
| `score mate -N` | A selective search found mate. Playback requires a complete legal winning line inside the allowance. This result alone is weaker than a checked strategy. |
| Centipawn score, longer mate or unverified counter-mate | The search continues. If the clock expires without an in-budget mate, the attempt fails. The result remains inconclusive and a retry can search again. |
| No usable final result | Playback treats this as an evaluation error. |

## Reproduce the study

Use Node 24, the workspace dependencies, Chrome, Python 3.12+, JDK 21 and a C++17 compiler with 128-bit integers. Use the prepared project environment and local copies of the pinned Pikafish release and NNUE. Run from the website root. The shell examples use Bash and extensionless executables. Append `.exe` on Windows. Point `XIANGQI_CP` to the compiled `xiangqi / Test / fullClasspath` and `PIKAFISH_REPO` to a Git checkout containing the pinned commit.

```bash
set -e
D=.tools/mate-quality
B=tools/mate_solver/bench
V=tools/mate_solver/verify
python "$V/build.py" --repo "$PIKAFISH_REPO" --strategies --avx2
C="$D/reference-bin/control"
referee() { java -Xmx2200m -cp "$XIANGQI_CP" "$V/PlaybackVerifier.java" "$D/$1.tsv" "$D/$1.checked.tsv"; }
```

`--avx2` enables the x86-64-v3 build used for measurement. The reference has stock evaluation, ordering, attacks, move generation and pruning. The only rule adjustment replaces Pikafish's adjudication with an unrestricted cycle check. The build separately checks the production attack tables against direct geometry. Use a new results directory when changing the catalog, build, flags or sampling procedure. Reference steps append rows and resume by ID. Never run two writers for the same step.

### Sample deviations

```bash
node "$B/reference.mjs" --step screen --engine "$STOCK_PIKAFISH"
node "$B/reference.mjs" --step oracle --engine "$C" --census
node "$B/reference.mjs" --step audit
node "$B/reference.mjs" --step follow --engine "$C"
node "$B/reference.mjs" --step following --engine "$C"
node "$B/reference.mjs" --step sample --engine "$C"
node "$B/reference.mjs" --step unranked --engine "$C"
node "$B/reference.mjs" --step six --engine "$C"
node "$B/reference.mjs" --step atlimit --engine "$C"
node "$B/reference.mjs" --step stress --engine "$C"
```

Set `STOCK_PIKAFISH` to the matching original native executable. The screen opens `data/local/puzzle-catalog.sqlite3` read-only and samples the active mate puzzles in `catalog_live`. It takes the first solver turn and, when available, a deterministic later turn. At each prefix it excludes **all** published attacking moves and takes the engine's preferred alternative after 65,000 nodes. Positions already over need no search. The audit checks the sampled prefixes against the catalog and verifies reference coverage. This sample emphasizes plausible deviations. It cannot estimate which moves people actually make.

For every longer live position the main reference uses one thread, depth 34 and a six-million-node cap. A negative defender mate score must match a complete terminal line within the allowance. An ordinary score is inconclusive.

Four additional studies test how the selection affects recall. They can share source games with the main study. Report each separately.

- The second-deviation sample follows a defense and a variable number of further turns in a winning line, then excludes the retained next move.
- The unranked sample takes one point per eligible test game. It excludes the screened choice as well as all published moves, then uses a hash to pick from the sorted remaining legal moves. It uses the same depth and node limits as the main study.
- The six-turn challenge follows a retained reference variation after a first or second deviation. It takes another departure at the point where it leaves exactly six turns under the original allowance. It skips the second departures already sampled above. Use `--source atlimit --minimum 6` to select only six-turn reference wins here.
- The stress sample takes a deterministic fraction of difficult cases whose initial reference returned a large advantage or an unusable mate. It uses depth 40 and a 36-million-node cap.

### Check short decisions

```bash
node "$B/short.mjs" reference --engine "$D/reference-bin/full"
node "$B/short.mjs" prepare
referee allshort
node "$B/cohort.mjs" assemble --name allshort --keep-duplicates
node "$B/playback.mjs" --corpus "$D/allshort.json" --threads 1 --ms 500 --output "$D/short-web.jsonl"
node "$B/short.mjs" compare --observations "$D/short-web.jsonl"
node "$B/cohort.mjs" replay --name allshort --observations "$D/short-web.jsonl"
referee allshort.replay
```

`ShortMate.cpp` uses unpruned minimax for up to three turns. The optional four- to six-turn audits use exact board caching and a node cap. They report unknowns separately. For second deviations from short wins use `reference.mjs --step repeat` and pass `--source repeat --name repeated` to both short reference and preparation.

For a separate check of false passes, repeat the short study with `--source follow --split test --holdout` and a new name for each of the default short horizon, `--horizon 4` and `--horizon 5`. Use `--source six --horizon 6 --split test --holdout` to include the six-turn challenge without filtering for a reference win. Give both `reference` and `prepare` the same selection flags. Assemble the checked cases with the board exclusions below and omit `--keep-duplicates`.

The reference uses 100 million nodes by default above three turns. For the final five- and six-turn checks, pass `--nodes 400000000` to `short.mjs reference`. The limits apply only to the offline checker.

### Separate development from final evaluation

The SHA-256 split assigns whole source games to development, validation and test in proportions of 25%, 15% and 60%. The final comparison reserves the test games. It excludes prior studies listed in `previous-puzzles.txt`, every game used in the short comparison and previously seen post-move boards. The site referee reconstructs each submitted position and verifies the reference variation before timing. The cohort retains a single positive per source game and removes duplicate boards.

```bash
node "$B/cohort.mjs" reserve --name reserved --source screen
referee reserved
node "$B/cohort.mjs" reserve --name reservedfollow --source follow
referee reservedfollow
node "$B/cohort.mjs" reserve --name reservedsix --source six
referee reservedsix
python "$V/build.py" --repo "$PIKAFISH_REPO" --moves "$D/reserved.checked.tsv"
node "$B/controls.mjs" select --split validation --name controls
referee controls
exclude=(--exclude-boards "$D/reserved.checked.tsv" --exclude-boards "$D/reservedfollow.checked.tsv" --exclude-boards "$D/reservedsix.checked.tsv" --exclude-boards "$D/controls.checked.tsv" --exclude-boards "$D/repeated.checked.tsv")
node "$B/cohort.mjs" select --split test --holdout --source oracle --name held
referee held
node "$B/cohort.mjs" assemble --name held "${exclude[@]}"
```

To exclude additional local study boards, run `cohort.mjs exclude --name previous --exclude FILE` with one or more JSON or JSONL inputs. Run `referee previous` and add its checked TSV to the board exclusions. Repeat selection and assembly with separate names and `--source following`, `--source unranked` or `--source stress`. For negative controls use `controls.mjs select --split test --holdout --name escapes`, `referee escapes`, then `controls.mjs assemble --name escapes` with the same board exclusions. This selects a different sample of moves for which the site's rules can independently demonstrate a counter-win or forced checking cycle.

### Verify whole strategies

```bash
node "$B/reference.mjs" --step strategies --engine "$D/reference-bin/strategy" --dir "$D/held-audit" --source "$D/held.json"
node "$B/cohort.mjs" strategies --name held --source "$D/held-audit/strategies.jsonl"
referee held.strategies
```

The instrumented reference emits one attack choice per position. If a trace is incomplete or longer than the reference line, the offline checker tries a 128 MiB table and then the deeper limits. It can also try depth 44 with a 32 MiB table and seven million nodes targeting the reference distance, then with 192 MiB and 18 million nodes. A complete strategy within the actual allowance remains valid even when no shorter proof is found. `--stress` starts with the deeper limits. These extra passes affect verification only. The timed clients use 16 MiB.

The independent site referee generates **every** legal defense, verifies every chosen attack, rejects cycles, checks terminal boards and recalculates the longest path. A previously verified subtree must still fit each new path's budget. The broader reference set keeps cases without a complete strategy so that the hardest positions do not silently disappear.

For a separate check of the minimum distance, the command below asks the full legal search whether a shorter win exists for each reference M6. It tests five turns only in the offline verifier. The timed clients receive the original allowance.

```bash
node "$B/short.mjs" reference --source held --name held-shorter --shorter 6 --nodes 2500000000 --engine "$D/reference-bin/full"
```

For the original run we tried 400 million nodes first. We checked the three unresolved cases again with 2.5 billion nodes and kept the first conclusive result per case. The command above applies the higher limit in one pass. Use a fresh output name if an earlier run already contains these IDs. Pass `--shorter held-shorter-oracle.jsonl` alongside `--strategies` in the report. Membership in the exact M6 group requires both a verified six-turn strategy and an exhaustive disproof of every win within five. A node cutoff leaves the lower bound unknown.

For the additional distance checks, run the same audit once for each length below and pass each resulting file with a separate `--shorter` argument to `report.mjs`. The group for exact M1 needs only a one-turn proof because every starting position has a legal defense. These checks describe a subset of the full sample. Every reference win stays in the original comparison, including wins with an uncertain minimum.

```bash
for distance in 2 3 4 5 7; do
  node "$B/short.mjs" reference --source held --name "held-shorter$distance" --shorter "$distance" --engine "$D/reference-bin/full"
done
```

For a separate check of unexpected claims, pass `--unresolved --source stress` to the selection command. Replay every detected line. An unresolved reference does not establish a loss. Keep these positions outside recall and false-pass rates.

### Time and compare

```bash
node "$B/playback.mjs" --mode standard --assets "$OLD_ASSETS" --corpus "$D/held.json" --threads 4 --history reuse --output "$D/fixed.jsonl" --prior-protocol "$OLD_PROTOCOL" --prior-output "$D/before.jsonl"
node "$B/playback.mjs" --corpus "$D/held.json" --ms 4000 --threads 7 --history reuse --output "$D/after.jsonl"
node "$B/cohort.mjs" replay --name held --observations "$D/before.jsonl" --observations "$D/fixed.jsonl" --observations "$D/after.jsonl"
referee held.replay
node "$B/report.mjs" --corpus held --out comparison --strategies held.strategies.checked.tsv before fixed after
```

Use the previous web asset directory, including the same NNUE, and the previous `pikafishProtocol.ts` for the optional baseline comparison. Both parsers consume identical UCI output. The timer covers dispatch through the final callback after loading the engine. The harness checks the final position with perft outside the timed search. Every counted positive is then replayed by the independent referee. Keep the same run order for replay and reporting. Separate reports cover different CPU profiles. A run with `--ms 500` tests headroom.

The report separates raw detection and detection by the deadline. For four-second runs, `bySecond` gives cumulative wins, intervals and paired comparisons at each second of the same search. It computes 95% Wilson intervals and exact two-sided McNemar tests for paired differences. The conservative comparison (`deadlineVsRawP`) gives the baseline credit even for a valid answer that arrived late and requires the new engine to answer on time.

`--history reuse` preserves one instance across a session. The default `cold` clears search state before each timed position. `reset` includes that reset in the timing. Use `--channel firefox` or `--channel webkit` to test another desktop engine. `--android emulator-N` targets an isolated Android emulator running Chrome with ADB on PATH. The test uses loopback and removes its temporary port mappings. `--responsiveness` also samples animation frames and timers. CPU counts and these sensitivity tests cannot guarantee performance on a particular handset.

For native Android use `mobile.mjs INPUT.json CASES.tsv` and compile `android.cpp` with the NDK for the tested ABI. Run `android-bench ENGINE.so pikafish.nnue THREADS MS < CASES.tsv > RUN.tsv` inside the device. Use the bridge from the actual APK. The optional `--lifecycle` flag, after MS, cancels a hint and changes thread count before each measured request. Decode with `mobile.mjs INPUT.json RUN.jsonl RUN.tsv THREADS MS` and use the same referee and reporting steps. For a comparison with ordinary search in the same binary, append `--standard` to the runner and decoder instead.

### Browser adjudication timing

For a second measurement, run the site's actual `evaluateAlternative` and `XiangqiPuzzleEngine` against a local rules service. Export `XIANGQI_CP` as above. Set `JAVA` to the JDK executable if it is not on PATH.

```bash
node "$B/playback.mjs" --mode application --ms 2000 --history reuse --corpus "$D/held.json" --output "$D/player.jsonl"
```

The timer starts with a loaded engine. It includes the player move request, thread selection, search, variation request, replay and decision. The loopback adapter uses the site's Xiangqi rules. Internet latency, initial downloads, puzzle navigation and animations are outside this measurement. Supply `--android emulator-N` to run the same check on Android. Add `--paced` to wait on the actual response timer and record `replyMs` alongside readiness time. Repeat the independent replay and report steps for the new output.

For paced runs the report separates measured callbacks for normal replies, later resolutions and inconclusive failures. It counts early timers and shows scheduler delay relative to the later of readiness and the policy's display time. This keeps a few milliseconds of timer jitter out of the extension rate. Use a separate output for each pacing setting.

### Frequency of longer waits

Use an unfiltered cohort to include attempts that might fail. With `screen` the alternative is the highest-ranked unpublished legal move under the fixed screening budget. Use `follow` for another departure or `sample` for a seeded move excluding the preferred alternative. No score determines inclusion. Each group contains one position per source game. Keep them separate.

```bash
node "$B/cohort.mjs" select --name choices --split test --unfiltered --source screen
referee choices
node "$B/cohort.mjs" assemble --name choices --limit 2500
node "$B/playback.mjs" --mode application --ms 2000 --history reuse --corpus "$D/choices.json" --output "$D/choices-player.jsonl"
node "$B/cohort.mjs" replay --name choices --observations "$D/choices-player.jsonl"
referee choices.replay
node "$B/latency.mjs" --corpus choices --out waits choices-player
```

The waiting-time report requires a two-second profile. It applies the one-second floor to wins and proved escapes and the two-second floor to inconclusive results, counting observed overruns. It reports the mean and percent delayed for these deviations. One scenario follows the stored prefix, deviates once and then follows the accepted line. Other scenarios vary the share of defensive turns needing fresh evaluation. The site stores no per-turn departure rate. These are scenarios, not measurements of human behavior.

### Flutter call timing

For an end-to-end check of the adult app's engine call, use a task-owned Android emulator. Start this local fixture service, then start the Flutter integration test in a second terminal. Supply one unrelated development case for initialization. The device receives the board, move history, legal replies and remaining turns. The clock covers the call to `NativePikafish.evaluate`, including its isolate handoff and polling. Loading the engine, transferring fixtures and replaying results with the referee happen outside that clock.

```bash
node "$B/device.mjs" --android emulator-5586 --warm "$D/development.json" --corpus "$D/held.json" --output "$D/flutter.jsonl"
cd ../lixiangqi-mobile
flutter test integration_test/puzzle_benchmark_test.dart -d emulator-5586 --dart-define=MATE_BENCH_PORT=19423
```

The runner uses a loopback socket and removes its own temporary ADB reverse mapping. Replay the observations with the same referee as for the browser. The app exposes the chosen line and score. It does not export per-win search certificates.

### Standalone proof checks

The standalone WebAssembly build only exports certificates for offline verification. It shares the production solver, checks the full input history, divides root defenses among the requested workers and uses a common deadline. A worker or path limit can yield `unknown`. The shipped application uses Pikafish's existing pool.

```bash
python tools/mate_solver/build.py
node --test tools/mate_solver/solver.test.mjs tools/mate_solver/bench/report.test.mjs tools/mate_solver/bench/latency.test.mjs
node tools/mate_solver/browser.mjs --corpus "$B/cases.json" --threads 4 --output "$D/unit.jsonl"
sbt 'set xiangqi / Test / unmanagedSources += file("tools/mate_solver/verify/MateProofVerifier.scala")' 'xiangqi/Test/runMain lila.xiangqi.MateProofVerifier tools/mate_solver/bench/cases.json .tools/mate-quality/unit.jsonl'
```

GPL-3.0-or-later. See the [source revision](../../public/pikafish-web/SOURCE.txt), [authors](../../public/pikafish-web/AUTHORS), [engine license](../../public/pikafish-web/COPYING.txt) and [separate network terms](../../public/pikafish-web/NNUE-License.md).
