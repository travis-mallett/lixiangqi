# JungleFish

JungleFish is LiXiangQi’s classical 7 × 9 Jungle Chess engine. The browser and the move service use the same freestanding C++ WebAssembly core. The engine uses handcrafted evaluation and requires no network weights or external endgame files.

## Search architecture

The board fits in one 64-bit word. Each animal has a precomputed destination mask for each square. The two rats’ locations remove blocked lion and tiger jumps. The search intersects these masks with friendly or enemy occupancy to generate legal moves, captures and den threats. Material, piece-square values, occupancy and the position hash update on make and unmake.

Iterative deepening searches around the previous depth’s score and widens the window on a miss. Principal variation search, a transposition table, history ordering and verified late-move reductions reduce the number of branches. Hash entries can be reused across quiet counts when the draw boundary is outside the search horizon. A counting filter rules out most repetition scans. Possible repetitions still require exact hash comparisons against the reversible game and search history.

Jungle has three entrances to each den. For each animal, three reverse breadth-first searches precompute the shortest route through each entrance. Evaluation looks up the fastest route to a currently unguarded entrance and also considers the two closest attackers, blocked river jumps and the rat’s ability to challenge the opposing elephant. The route distances assume empty squares. The search resolves actual blockers and captures.

A quiet invasion of a trap threatens den entry. When the defender can still draw on the clock or by repetition, the engine examines all legal replies. Otherwise the only defense is to capture the sole invader, and the engine generates those captures directly. A guarded null-move search tests cutoffs when both sides have at least four animals, both den zones are clear and the quiet clock leaves room. Deep cutoffs require verification with a real move search. Shallow scout searches omit late, low-ranked quiet moves outside immediate den attacks and defenses. Each worker has a 40 KiB cache for position evaluations. Tactical search bounds use spare transposition entries.

With one animal on each side, the engine constructs a distance-to-win table for that material pair on first use. A capture ends the game, which lets the engine compare the winning distance directly with the remaining quiet plies. A previously repeated position can invalidate a winning line and sends the engine back to repetition-aware search. The exhaustive test independently generates moves and solves all 320,136 legal non-den positions for both turns across the 64 material pairs. Published research has solved larger material sets under its own rules. [Van Rijn and Vis, *Endgame Analysis of Dou Shou Qi*](https://arxiv.org/abs/1604.07312)

Browser analysis searches the previous best move first, then distributes the remaining root moves among persistent Web Workers. Each worker retains its transposition table between depths. The coordinator divides the memory and node budgets, sums the nodes actually visited, and validates each variation against the current board and game history. It makes and undoes only the proposed moves. Cancelling terminates busy workers even on a page without shared memory. The website defaults to the Lichess recommendation (all reported logical processors on odd counts, one fewer on even counts, clamped to the engine limit). The control tops out at 32 because eight animals can each have at most four root moves. Fewer workers are needed for shallow searches or restricted move lists. The server move worker uses one thread and 2 MB of hash per engine.

The move service offers ten levels. Level 1 samples uniformly from the legal moves. Levels 2–4 progressively reduce the chance of an unsearched move. Level 10 searches up to 850,000 nodes per turn. An identical retried job produces the same beginner move.

## Build and run

With Clang and its WebAssembly linker on the path, run these commands from the repository root. Set `CXX` to select a different Clang executable.

```sh
node external/junglefish/build.mjs
node public/junglefish/uci.mjs
```

The second command accepts UCI commands on standard input. For example, enter `uci`, `isready`, `position startpos` and `go nodes 65000`. The browser starts the engine on demand in a Web Worker.

## Verification and benchmarks

Run the following from the repository root. The depth benchmark starts each position with a cold hash. The match benchmark uses the shipping JungleFish UCI search and the selected opponent, a fixed opening seed and reversed colors. Each game runs through its result. Reported search time excludes the UCI event-loop waits.

```sh
node --test external/junglefish/*.test.mjs
node external/junglefish/depth-benchmark.mjs public/junglefish 18
node external/junglefish/benchmark.mjs --jungle /path/to/archived/junglefish.wasm 64 40000 60000 256
```

Place the archived engine’s matching `engine.js` beside its WASM. The original binary’s SHA-256 is `e9dd5e633c808ba5a5cd20a9db88b28c42348b9638b55b1ec7c916466f530652`.

### Den defense and search efficiency

The previous engine (SHA-256 `4d2d5e01e99daa73d3cc3c951c9bb79679f427bf24f1cfc8a5cf6bbc002b5aa2`) reproduced all 38 archived losses. All ended in den entry. In MistyJungle opening 329, Black's 49th move `b1b2` let the tiger jump `c3c7` and force entry through the c-file. At the same 80,000-node budget the revised engine played `e7d7`. Replaying all five MistyJungle losses from their openings yielded three wins and two draws. Replaying the 33 losses to the original JungleFish yielded 16 wins, ten draws and seven losses.

The following matches used fresh openings and both colors. A draw earns half a point. Both JungleFish versions used one thread and 2 MB of hash.

| Opponent | Opening indices | Nodes per move (revised / opponent) | Wins | Draws | Losses | Score |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Previous JungleFish | 620–715 | 45,000 / 45,000 | 60 | 99 | 33 | 57.0% |
| Previous JungleFish | 800–895 | 30,000 / 45,000 | 50 | 101 | 41 | 52.3% |
| MistyJungle v0.0.7 | 720–751 | 80,000 / 80,000 | 36 | 22 | 6 | 73.4% |

On those same 64 MistyJungle games the previous engine scored 72.7% (34 wins, 25 draws, five losses). The effect against this opponent on fresh openings was small. Isolating the new route evaluation against the otherwise identical search gave 34 wins, 64 draws and 30 losses at 35,000 nodes per move (openings 1020–1083). At equal node budgets the revision used 65.9 seconds of search time to its predecessor’s 60.0 seconds. Across the reduced-budget match it used 39.5 seconds to its predecessor’s 49.7 seconds. Approximate 95% intervals for the score, using each color-swapped opening pair as one observation, are 52.0–62.1% at equal budgets and 47.9–56.8% at reduced budget.

For a fixed-depth comparison, take the position halfway through each of the 33 archived losses to the original JungleFish. Keep the complete game history and start with an empty transposition table each time. At depth 13 the total fell from 27,302,101 nodes to 10,740,380. The median total search time over five alternating runs fell from 3.47 seconds to 1.54 seconds on the i9-13900HX. The revision searched fewer nodes in 27 of the 33 positions.

At depth 14 across the opening, river middlegame and the two individual loss positions, shallow quiet-move pruning reduced the stronger evaluator's node count from 7,735,133 to 4,673,043. Guarded null-move pruning then reduced it to 3,465,061. With the final search held fixed, enabling the 40 KiB evaluation cache reduced seven-run median search time from 536 to 500 ms at identical node counts. In a separate coordinator benchmark, 5,000 validations of an eight-ply variation after 68 game plies fell from 41.6 to 3.5 ms (seven-run medians). On the individual elephant-defense position the revision visited 1.34 million nodes versus 1.07 million previously.

To reproduce the loss study, use the original match JSONL files, the previous binary and its matching driver. The replay writes the opening, side, complete move history after the opening, positions and available UCI scores. The midpoint benchmark takes every record in that file.

```sh
node external/junglefish/benchmark.mjs --engine "$PREVIOUS/junglefish.wasm" --replay-losses "$ARCHIVE/uci-heldout.jsonl" --jungle "$ARCHIVE/baseline/junglefish.wasm" 64 40000 60000 > previous-losses.jsonl
node external/junglefish/benchmark.mjs --replay-losses "$ARCHIVE/uci-misty.jsonl" "$MISTY_WASM" 32 80000 80000
node external/junglefish/depth-benchmark.mjs public/junglefish 13 --replay-midpoints previous-losses.jsonl
node external/junglefish/depth-benchmark.mjs "$PREVIOUS" 13 --replay-midpoints previous-losses.jsonl
node external/junglefish/depth-benchmark.mjs public/junglefish 14 --loss-positions
node external/junglefish/benchmark.mjs --jungle "$PREVIOUS/junglefish.wasm" 96 30000 45000 800
```

### Initial classical search and browser threading benchmarks

The measurements below compare the original engine with the first threaded release, before the den-defense work above.

### First classical search revision

These measurements compare the original engine with revision `4d2d5e01`, before the den-defense changes. At depth 18, single-threaded UCI search reduced the opening from 411.4 million nodes to 40.1 million. The river middlegame in the depth benchmark fell from 199.0 million to 5.6 million. In the rat-versus-elephant example, the engine reports a forced seven-ply win and its full continuation after four root moves at depth one.

On an Intel Core i9-13900HX with Node 24, three alternating cold-hash runs at depth 16 gave the following median single-thread times. Each version ran its own UCI driver.

| Position | Original | Revised | Original nodes | Revised nodes |
| --- | ---: | ---: | ---: | ---: |
| Opening | 7.65 s | 0.54 s | 47,287,010 | 5,303,181 |
| River middlegame | 8.04 s | 0.12 s | 53,364,780 | 1,129,373 |

In Edge on the same machine, the opening reached depth 18 in 4.60, 3.18, 3.02, 2.82 and 1.87 seconds at 1, 2, 4, 8 and 16 threads respectively, with a total 64 MB hash budget. This run used no cross-origin isolation. Different worker counts change move ordering, selective reductions, nodes and sometimes the preferred line.

In the following color-swapped matches, a win counts for one point and a draw for half a point. Budgets are nodes per move. Times are cumulative across both colors.

| Opponent | Games | Node budgets (JungleFish / opponent) | Wins | Draws | Losses | Score | Search time (JungleFish / opponent) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original JungleFish | 128 | 40,000 / 60,000 | 43 | 52 | 33 | 53.9% | 43.6 s / 100.0 s |
| MistyJungle v0.0.7 | 64 | 80,000 / 80,000 | 43 | 16 | 5 | 79.7% | 50.5 s / 227.2 s |

The independent opponent is the classical MistyJungle v0.0.7 engine at revision `3b2babb5439104ad991016abf12c1e6edb689dcb`, with its default search extensions. Both engines ran in WebAssembly on one thread. Nodes have engine-specific costs. [MistyJungle source](https://github.com/brianhliou/misty-jungle/tree/3b2babb5439104ad991016abf12c1e6edb689dcb)

To reproduce the matches, enable Rust’s `wasm32-unknown-unknown` target. With the pinned upstream checkout in `$MISTY`, run the following commands from the LiXiangQi repository root.

```sh
tmpdir=$(mktemp -d)
cp external/junglefish/benchmark-baseline.rs "$tmpdir/adapter.rs"
cp "$MISTY/jungle_rust/src/engine.rs" "$tmpdir/misty-benchmark-core.rs"
rustc --edition=2021 -Awarnings -O --target wasm32-unknown-unknown --crate-type cdylib "$tmpdir/adapter.rs" -o "$tmpdir/misty.wasm"
node external/junglefish/benchmark.mjs "$tmpdir/misty.wasm" 32 80000 80000 320
```

Each output line records the opening, both results, cumulative search time, nodes and turns. `X` counts rule disagreements. Both runs completed with zero disagreements.
