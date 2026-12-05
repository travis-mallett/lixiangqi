# LiXiangQi rules and engine boundary

LiXiangQi is an independent Xiangqi application. The inherited application
infrastructure remains useful, but former-upstream game behavior is not its
rules authority.

`modules/xiangqi` owns native legal moves, position transitions, notation and
versioned adjudication. A rules position is the initial FEN, complete ancestor
move sequence and ruleset. History-dependent adjudication must not start again
from a selected node's FEN. See [Tiantian rules](TIANTIAN_RULES.md).

Native coordinates cover `a1` through `i10`. Study trees, APIs, persistence and
browser components retain literal coordinates. Only the explicit Pikafish UCI
boundary converts to the engine's zero-based rank convention. The shared
`chessgroundx` board consumes native ten-rank coordinates directly.

Pikafish supplies search and evaluation, in the browser or through the native
worker. It is not the application's adjudication authority. Requests retain the
initial position and branch moves, restrict root search to native legal moves,
and validate complete returned principal variations before application. Invalid
lines produce an explicit failure; no valid-prefix truncation is substituted.
Pikafish's search policy and the application's Tiantian policy are distinct:
search quality and availability in policy-divergent continuations need further
end-to-end verification.

Study server analysis and private external engines use the native worker in
`external/pikafish_worker/analysis.py`. Their queues, authentication, bounded
resources and source-history checks are documented in
[native study data](native-study-data.md) and
[operational recovery](xiangqi-study-operations.md).

Browser analysis avoids server search CPU. Server analysis requires an actual
worker; an unconfigured worker is not a passed verification. The
[conversion ledger](xiangqi-study-conversion.md) records remaining checks.

## Janggi

Tournament Janggi uses the Fairy-Stockfish referee pinned by PyChess. Replay always
starts from the chosen horse and elephant formation and includes the entire branch.
The native adapter returns Korean move notation, legal moves and point results.
Fairy-Stockfish search uses one-based ranks and receives the referee's legal root moves.
The website and study gateway both package the referee library.
[Source version and reproducible builds](../external/janggi/README.md)

## Custom variant engines

### Position, search and resources

- The rules module owns legal moves, results and replay. Supply the engine with the rules version, position and history needed for repetition, quiet-move and elimination decisions. BanqiFish receives public observations and remaining identity counts. KingdomFish receives the complete TK1 position, including controllers, eliminations and repetition history.
- Keep search off the UI thread. For analysis, accept thread count, depth or time, total nodes, legal root restrictions and MultiPV according to the engine's capabilities. Implement parallel work before exposing a selector. Restrict worker creation to available root work, divide the node allowance for the entire search, and account for each worker's memory. A change of position, options, engine, tab or enabled state must cancel obsolete work and suppress late messages.
- Report completed depth, cumulative visited nodes (including unsuccessful deeper iterations), ranked distinct legal root actions, and their continuations. With parallel root groups, advance depth only after every group finishes that iteration. Preserve the latest completed ranking on interruption. A provisional choice that exhausted its budget before depth one has depth zero. In multiplayer games rank by the mover's utility and keep every player's utility in the result. In games with chance outcomes, terminate the visible variation at an unresolved public event.
- Replay returned variations through the authoritative rules before exposing arrows or accepting moves. Keep analysis budgets separate from calibrated bot levels. Record a reproducible build, its source revision, license and required assets when introducing a compiled engine.

### Analysis interface

Use the shared analysis settings, engine-status formatter and localized strings. During search show the current board's completed depth and cumulative nodes, for example **Depth 20 · 5.5M nodes**. Append **Search complete** on normal completion. Distinguish time limits and unavailability. A batch of positions has its own progress indicator or save status. Browsing a different position must never show the previous position's progress.

Use the browser's reported logical processor count and the engine's real limits. For local searches, the Lichess recommendation is the processor count for odd counts and one fewer for even counts, clamped to the engine's supported range. Start there on first use, honor saved choices within the current range, and show the value against the maximum. Mark the recommendation with green ticks and use the localized thread help. Hide the selector when only one thread is available. A remote engine supplies its own limits. See the [Lichess calculation](https://github.com/lichess-org/lila/blob/master/ui/lib/src/ceval/ctrl.ts) and [settings view](https://github.com/lichess-org/lila/blob/master/ui/lib/src/ceval/view/settings.ts).

### Verification and shipping

Exercise the shipped worker and WASM from a real browser. Check a single-thread run, a run with multiple active workers, legal MultiPV, resource ceilings, cancellation, changed settings and an interrupted search. Cover variant-specific cases such as Banqi flips, Three Kingdoms elimination or Jungle den entry. Benchmark speed at comparable work and strength with paired games or an independent oracle. Node throughput alone cannot establish strength.

Register every runtime dependency for hashed asset deployment, including nested workers and WASM. Record which engines run on the server and which run on the device. Reconcile adult mobile and Kids against their actual features before release.

The website builds KingdomFish's handcrafted evaluator from [the pinned AGPL-3.0 source](https://github.com/travis-mallett/KingdomFish/tree/7c7e2a4ba3b0e4a72afc238c4cdc8a5b8db1b5da). With Emscripten available, run `python scripts/kingdomfish/build.py ../KingdomFish` from this repository. The pinned checkout's `include` and `src` must be clean. The Scala.js bundle supplies the canonical TK1 rules. Rebuild that bundle with `threeKingdomsJs/threeKingdomsBrowser` when its rules change. For BanqiFish see [its build and test instructions](../external/banqifish/README.md). Run `node --test external/banqifish/*.test.mjs` to exercise both shipped search modules and their worker pool.
