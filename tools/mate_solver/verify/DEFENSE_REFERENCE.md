# Independent labels and measurements for every defense

These are offline, single-threaded research tools for regular unrestricted checkmate puzzles. They operate on the same four input fields and emit one JSON object per line. Neither executable reads a previous verdict, published solution, score or engine suggestion. Their input is the position and history a user actually played, including the submitted move.

## Building and checking

Compile `DefenseReference.cpp` and `DefenseFeatures.cpp` as separate executables with `DefenseCase.h` beside them. Use the same original Pikafish objects as the short minimax referee in `verify/build.py`. Link both before any strategy instrumentation or compact attack table replacements. The independent referee uses stock move generation, ordinary `do_move` and legality. It never calls search, evaluation, rule adjudication or an online service.

```bash
V=tools/mate_solver/verify
B=.tools/mate-quality/reference-bin
python -B "$V/test_defenses.py" --reference "$B/defenses" --features "$B/defense-features" \
  --network .runtime/pikafish/pikafish.nnue
"$B/defenses" < cases.tsv > reference.jsonl
"$B/defense-features" < cases.tsv > geometry.jsonl
"$B/defense-features" .runtime/pikafish/pikafish.nnue < cases.tsv > features.jsonl
```

Each input line has exactly four tab-separated fields. Use a unique ASCII identifier, the initial six-field FEN, a space-separated sequence of zero-based UCI moves including the submitted move, and an integer remaining attacker allowance between 1 and 48. Histories must be nonempty and legal. The root after the final move must still have a legal reply. The tools do not decide whether a submission is off solution. Assemble and check that property in the cohort audit.

Both executables echo `id`, `fen`, `moves` as an array and `remaining`. The FEN is echoed unchanged. Its move counters are reset internally because the unrestricted objective ignores them and a recorded halfmove counter can exceed the ordinary play limit. Before joining records, verify exact equality of all four fields, unique IDs, full expected coverage, and the candidate move sets. Reject a malformed or incomplete run. Duplicate IDs and malformed inputs fail with exit 1. SIGINT or SIGTERM cancels without emitting a partial record.

## Proofs and unknowns

The optional positional argument to `defenses` sets a per-candidate visit limit from 1 through 2^60 inclusive. Defaults are 900,000,000 for R1 through R3, 131,072 for R4 through R5 and 4,096 beyond that. The limits govern every horizon, including short ones. Values in `nodes` are visits spent per candidate, including earlier partial attempts. `limit` is the per-candidate cap. The reported `ms` covers the offline work inside a parsed root, excluding setup and output. It does not measure move submission latency.

The `defenses` object maps each legal UCI defense to a result.

| Value            | Meaning                                                                                                                 |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Positive integer | The attacker can force checkmate or stalemate after that defense within this many turns. The bound need not be minimal. |
| 0                | This defense defeats all legal attacks through the given allowance.                                                     |
| -1               | The candidate is unresolved.                                                                                            |

The root `status` is `loss` for the attacker if any legal defense has result zero. It is `win` if all defenses have a positive result. Every other root remains `unknown`. A loss does not establish that a different, unresolved candidate also works. Never turn unknowns into negative training examples.

An unrestricted attacking strategy needs one move and must survive every legal defense. A checking-only or quiet-limited strategy that meets those conditions is a valid positive witness. A failed restricted attack can only exclude other attacks within the tested restrictions. For example, a miss against R turns and at most q quiet moves rules out unrestricted mate through min(R, q). The final full probe admits every legal attacking move. Its last ply checks both stalemate and checkmate, even after a noncheck. If the defender terminates the game by leaving the attacker no legal moves, the attack fails.

The separate checking-defense probe allows every attacker continuation, including nonchecks. A repeated attack position on the current path permits repeating the chosen defenses for fewer remaining turns. Every legal attack on the cycle still needs coverage. The probe stores no open cycles in the transposition table. The table checks the entire board and side, with a new generation and reset move hints for each input row. A hash collision may evict work but cannot establish a verdict.

Root labels at longer horizons are a selected sample. Report solved wins, solved losses and unresolved roots separately by allowance. Report candidate misses, uncertified choices, missing predictions and conditional selection accuracy separately. A checked escape proves only that one defense survives. Use an independent certificate or a deeper exact probe for an alternative choice when needed.

## Candidate measurements

`defense-features` computes the `features` object keyed by legal UCI defense. Its `shapeUs` clock measures candidate enumeration and geometry. A supplied network adds `neuralUs` for local Pikafish NNUE evaluation and a small tactical search. These times exclude parsing, startup, network loading, model evaluation on extracted features, output and any IPC. Keep them distinct from end-to-end timings.

| Fields                           | Meaning                                                                                                                                 |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `fromType`, `toType`, `takes`    | Moving and captured piece types, then the captured piece value in engine units.                                                         |
| `checks`, `safe`                 | Whether the candidate checks, then whether its static exchange estimate reaches zero.                                                   |
| `replies`, `threats`, `captures` | Legal attacks, checking attacks and capturing attacks after the candidate.                                                              |
| `major`, `pins`                  | Largest immediate capture value available to the attacker and number of friendly blockers on the defending king.                        |
| `minMob`, `minQuiet`             | Minimum legal defenses after checking and nonchecking attacks. A value of 99 denotes no attack of that kind.                            |
| `only`, `answers`, `replyCheck`  | Checking attacks with a sole reply, total replies to all checking attacks and checking attacks that allow a countercheck.               |
| `immediate`, `terminal`          | Count of immediate terminal attacks and whether the candidate already leaves the attacker no legal move.                                |
| `raw`, `nn`, `guard`             | Optional defender-oriented raw network sum, estimate after shallow check evasion and estimate after a tactical search up to four plies. |
| `effort`, `bound`                | Search calls including the cutoff test, and whether the tactical call budget was reached.                                               |

The tactical estimate favors checks and captures and shares a 32-call budget with the shallow check-evasion estimate. It can stop on a partial branch. A large score, even 30,000, supplies no proof. The feature extractor writes no verdict.
