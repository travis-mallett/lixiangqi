# Pikafish web build

This produces the browser engine for live Xiangqi analysis, puzzles and bots. It pins official
Pikafish release `Pikafish-2026-09-06` at commit
`4c17cee11f888ae1d48a9494f2e2239f019f0a1f` and follows the architecture of
[`lichess-org/lila-stockfish-web`](https://github.com/lichess-org/lila-stockfish-web):
an Emscripten ES module, shared WebAssembly memory, pthread workers, a blocking
UCI command queue, and an NNUE buffer supplied by JavaScript. The bridge streams
Pikafish's Zstandard-distributed network directly into the evaluator using bounded
decompression windows. It supports the replication API's rewind operation and
rejects incomplete frames, without retaining a full decompressed intermediate.
Streaming brought the observed WASM heap from approximately 461 MiB to 320 MiB.
Compact rank and file attack tables brought it to about 274 MiB in the two-thread
smoke test with the same network. Total browser memory also includes the page,
workers and JavaScript buffers. The standalone bot uses one search thread and a
16 MiB hash table.

Install and activate Emscripten 5.0.7, place the matching `pikafish.nnue` at
`.runtime/pikafish/pikafish.nnue`, then run:

```console
python scripts/pikafish-web/build.py
```

The generated GPLv3 engine, license, exact-source pointer, and NNUE network are
written to `public/pikafish-web/`. The application caches the large NNUE file in
the browser's OPFS or IndexedDB after the first download.

The canonical release and checksums are in `scripts/pikafish/release.json`.
Run `python scripts/pikafish/install.py` to install or update both native engines
and their matching network. Run it with `--check` to verify without changing files.
The browser network is an ignored build artifact, not a Git LFS object. Before
an asset build in a fresh checkout, prepare it from that same verified installation:

```console
python scripts/pikafish/install.py --browser-dir public/pikafish-web
```

This downloads and checks the official release when needed, then publishes its
network atomically. Existing current installations need no download. Add `--check`
to verify both the installation and browser copy without modifying them. CI,
the Windows installer, and `push-local-live.ps1` perform this step before hashing
or packaging assets. Keep the WASM, JavaScript, source archive, manifest and notices
in Git; do not add the generated network or upload it to GitHub LFS.
The universal native binaries select the available CPU instruction set themselves.
Stop running engine workers before updating their executable and network.

The browser build uses the official network, WASM/SSE4.1 SIMD and pthreads.
`pikafish-web.patch` adapts the UCI input queue, network loading and version
identification. Network verification stays enabled. Callers must supply full
six-field FENs and legal history and surface any engine errors. Invalid commands
can terminate the engine.

## Bounded puzzle search

The browser and adult mobile app compile the same `scripts/pikafish/mate`
sources. Their compact attack tables implement the same geometry for all modes.
Timed single-PV puzzle checks use `go movetime 1000 puzzleexact` followed by
the legal root moves (`searchmoves`). Each worker keeps its last exact completed
iteration. Once the workers stop, the winner supplies both the final score line
and best move. Without a completed line, return `bestmove (none)`. Bounded
mate requests enable the same fallback automatically. A verified proof always
takes priority. Analysis and ordinary bot searches keep their usual behavior.

For an unrestricted position after the player moves, use one principal variation,
all legal defenses and `go movetime 2000 puzzlemate R`. In the clients,
deduct elapsed time since submission and reserve time for the final rules
replay. The reserve is twice the initial move latency, capped at 200 ms.
Replace `R` with the
number of **future player turns** (1 through 48). When supplying `searchmoves`,
put it last and include every defense exactly once. A disagreement with the
engine's legal move list leaves the position unscored. The engine reserves
up to 60 ms for dispatch and returning the result.
Both the solver and Pikafish share the configured workers and deadline.
The first second is the normal display delay. The native search continues
without a restart if it has no decision then. A counter-mate can only
end an attempt early after the solver has verified all replies. If the
ordinary search reaches its internal depth ceiling first, the solver can
use the rest of the clock to finish the decision.

The short solver can emit `score mate -N proved` with a terminal line, or
`score nomate R proved` with one escaping defense. A verified escape rules
out an in-budget win. A longer mate may still exist. An unfinished proof
returns control to Pikafish. Its regular mate score still requires a matching
best move and a legal terminal line. A centipawn score never establishes mate.
Clients retain the last exact single-PV result matching the final move, even
when the chosen worker reports a lower depth than the progress display.

For `R <= 9`, the helpers or a lone worker enforce the turn limit once
search depth is within six plies of the cutoff. With multiple workers the
main worker can still find a longer mate for feedback. At any distance,
if one worker finds a longer mate, all workers enforce the limit. A live position at the cutoff counts as
survival for this search only. Workers use separate transposition table
keys for different remaining move counts. They can exchange mate bounds
that fit the allowance. A cutoff evaluation cannot serve as a proof.

To recognize quiet attacks, the search also asks whether passing would
expose the defender to a checking mate within two turns. That probe guides
move selection and can extend a capture-only search to examine real replies.
The hypothetical pass never counts as a defense or establishes a win.

## Redistribution

Every browser build publishes `pikafish-source.tar.gz` beside the executable.
It contains the exact patched upstream tree, bridge, patches, release manifest and
build scripts. `AUTHORS`, `COPYING.txt`, `UPSTREAM-README.md`, `NNUE-License.md`,
`SOURCE.txt` and `NOTICE.html` accompany the executable and network. The analysis
engine name links to the notices. Preserve these files when deploying or mirroring.
The engine and browser modifications are GPL-3.0-or-later. The NNUE weights have
separate terms: legal use only, and commercial use requires permission. The site
operator must obtain that permission before commercial use; attribution alone
does not grant it. Upstream also acknowledges Px0 training data under ODbL.

To rebuild from the downloadable source bundle, extract it, activate Emscripten
5.0.7 and use Python 3.11 or newer. Obtain `pikafish.nnue` from beside the source
download (the build verifies its SHA-256 against the manifest), then run from the
extracted bundle root:

```console
python scripts/pikafish-web/build.py --source-dir Pikafish --nnue pikafish.nnue
node scripts/pikafish-web/smoke.mjs
```

LiXiangQi contributors updated the engine modifications on 2026-12-18.
All modes use the full network.

The loader uses the asset manifest's content hashes, so server restarts do not
invalidate unchanged networks. Native network loading reports invalid data as an
error; the browser evicts those cached bytes before offering a retry. Preparation
completes only after the configured native engine acknowledges `isready`.

If the maintained patch changes, use a new `--build-dir` when rebuilding. Existing
checkouts are checked against the patch rather than silently compiling stale code.
Deployment packages the generated assets and rebuilds their hashed manifest. The
adjacent `lixiangqi-beta-deployment/push-local-live.ps1` verifies the pinned native
release and prepares the browser network before packaging, and includes its licenses and source pointer. Asset
publishing preserves the canonical browser directory so notice and source links
remain accessible. No server-side data migration is needed for this engine update.

The release archive and extracted network are verified against pinned SHA-256
digests by `scripts/windows/Install-Pikafish.ps1`. Pikafish engine code is
GPL-3.0-or-later, while the official Pikafish NNUE weights carry the separate usage terms
published by the [official Networks repository](https://github.com/official-pikafish/Networks#nnue-license).
