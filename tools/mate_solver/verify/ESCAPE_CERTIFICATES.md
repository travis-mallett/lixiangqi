# Independent bounded escape certificates

Run these offline tools from the LiXiangQi root. Python 3.12+, the pinned local Pikafish Git repository and a C++17 compiler supporting 128-bit integers are required. The build uses the existing verifier preparation script. Adjust the compiler and paths for the local checkout.

```bash
set -e
V=tools/mate_solver/verify
B=.tools/escape-build
python -B "$V/build.py" --certificates --repo "$PIKAFISH_REPO" --output "$B" --compiler clang++ --avx2
python -B "$V/test_escape_certificates.py" --bin "$B"
python -B "$V/confirm_escapes.py" --bin "$B" --output .tools/escape-replay \
  --corpus "$CORPUS" --observations "$TIMED_PLAYBACK"
```

Use `--avx2` only on an x86-64-v3 host. The checker uses the original source at the pinned revision. The exporter uses the corresponding playback build, instrumented in a temporary directory. After a solver edit, repeat the build. The trace hooks in `build.py` check that the expected solver code is still present and stop the build if a hook needs review.

Use one playback run per invocation. Only observations reporting an explicit no-mate proof matching the actual allowance and returned defense are candidates. The runner prints the corpus and observation counts, including for partial runs. It can also read `--cases path/to/input.tsv` in place of the two input files. Supply one row per observation with no header and five tab-separated fields.

1. Unique case ID
2. Initial Xiangqi FEN
3. Space-separated zero-based UCI moves including the submitted move
4. Solver turns left after submission, from 1 through 48
5. Observed defense in zero-based UCI

The original history is replayed legally. Counter fields are normalized for unrestricted play. This tool does not determine whether the submitted choice was in the solution tree. Use the playback corpus audit for that check.

## What is verified

A defender needs one legal move. The attacker gets every legal reply, including non-checks. The proof ends immediately if the attacker has no reply. After the last allowed attack there must still be a legal defender move. Both checkmate and stalemate therefore invalidate the defense. No position evaluation or timeout supplies a leaf.

The exporter records defensive choices during search. A strategy that survives `d` turns against at most `q` non-checks suffices for at most `min(d, q)` unrestricted turns. The collector runs before cache replacement, so evictions do not erase witnesses. It can also collect counterplay and reconstruct counter-mate strategies. A subsequent traversal keeps only moves needed by the selected strategy. Failure to recover all branches produces `unknown`. Reconstruction may use more work than the measured search. It establishes the truth of the same observed defense and supplies no timing evidence.

The separate checker reads no solver code or engine transposition entries. It uses stock move generation and ordinary `do_move` to regenerate all attacks. It validates the root defense, every chosen response and every horizon. The memo key uses all 90 squares and the exact remaining allowance. Only defender positions enter this table. Repetitions consume turns. Every certificate must be consumed exactly.

## Output files

A fresh directory receives `cases.tsv`, `certificates.tsv` and `checked.tsv`. Keep these local. A row in `certificates.tsv` contains the case ID, construction method, solver work count and a stream of concatenated UCI moves. The work count excludes the initial counterplay probe, extraction and checking. It is not a speed comparison. The sequence records one move for each first-visited defender position at its specific remaining allowance, in depth-first order. Legal attacker edges are sorted by `Move::raw()` ascending and are implicit. At zero remaining turns no move is encoded.

Each checked row gives the case ID, `proved` or `unknown`, observed defense, remaining turns, distinct defender decisions, attacker edges explored, live horizon leaves and repeated subtrees. Exit 0 means every input was proved. Exit 2 means some reconstructions were unresolved. Any malformed or invalid proof fails the run. Increase `--nodes` in a fresh output directory to retry unresolved searches. This cap applies per invocation of the offline solver. It never changes the timed client.

To verify existing certificates alone, use `"$B/escape-check" certificates.tsv < cases.tsv > checked.tsv`. In PowerShell the Python runner handles redirection without text-encoding conversion.
