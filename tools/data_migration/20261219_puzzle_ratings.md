# Puzzle ratings 2470 v1

The first normal push-local-live activation runs this after puzzle-stats-v1, before writers
reopen. The release requires the matching sibling push-local-live.ps1 and push_transport.py.
No extra switch is needed. PrepareOnly only prepares the files. The completed marker
in lichess.schema_migration is puzzle_ratings_2470_v1. Subsequent activations skip replay.
Use a full application build on the first deployment so the new replay entry point is present.

## Data contract

- Local release preparation scores verified catalog positions, including retired puzzles with
  retained playback. It uses the staged Xiangqi rules and Python estimator. Seed Elo is
  round(2470 × (estimatedElo / 3000)^1.25), deviation 350, volatility 0.09. The seed is
  capped by construction. Later Glicko updates can exceed 2470.
- The catalog-side seed cache is keyed by estimator source, migration source and rules jar.
  Every record binds its ID to a SHA-256 of FEN, line and playback. Only matching records are
  reused. Unpublished catalog entries are harmless. Missing or changed server entries abort
  before writing. Refresh the local verified catalog and repackage in that case.
- After writers stop, the Python exporter reads the authoritative live inventory, first
  encounters, creation dates, per-user counts and dated history. It passes anonymized player
  keys to the staged Scala replay in chronological order, breaking timestamp ties by round ID.
  No preview users, game ratings or locally computed player standings are uploaded.
- The December 13 reference snapshot lacked explicit rated flags. The 2,909 reconstructed
  encounters contain 2,702 rated results. The exceptions file carries the preview decisions
  for 233 non-default cases keyed by truncated SHA-256 of puzzle ID, a colon and UTC epoch
  milliseconds. Other rows through the cutoff use the recorded outcome and theme and count as
  rated. The reconstruction used earlier snapshots, daily history, counts and a fixed sampling
  seed for ambiguous exclusions. This is an estimate. The cutoff is the final included round.
- Later rounds honor explicit first-attempt evidence where present. The algorithm reconciles
  the last rated time, daily coverage and total rated count. When legacy rows remain ambiguous,
  it chooses deterministically without consulting success or difficulty. The reported ambiguous
  count covers only later optional candidates. Inconsistent counts, missing users, missing
  puzzles or an active publication stop the migration. Investigate before retrying.
- Ratings start at 300 with deviation 500 and volatility 0.09. Both overall and objective
  results use the puzzle-only zero floor. The replay uses ordinary training weights, with no
  extra fade. It cannot recover unrecorded historical decisions such as throttling.
- The migration updates puzzle Glickos, puzzle performance and histories, objective performance,
  first-attempt summaries and existing activity ratings. Solve counters, votes, authored data,
  game ratings and other account fields are preserved. The application publisher rebuilds
  paths from the new ratings. Full mixed-path coverage is checked before completion.
  Puzzles published after this one-time cutover keep the separate authoring workflow.

## Failure and recovery

Keep writers and public ingress stopped after any partial write. The wrapper first checks the
plan and creates a private sibling directory ending in -puzzle-ratings-v1.XXXXXXXX with
compressed mongodump archives, absent.txt, input.tsv, replay.txt and SHA256SUMS. It shares the
existing puzzle-stats-v1.pending gate. The gate contains the recovery directory path.
Protect the archives like production data. Do not delete the pending gate to force a restart.

Before mutation, resolve any inventory or history mismatch against the authoritative source.
If interrupted after mutation, inspect schema_migration and the activation journal. A complete
marker skips the migration. For a partial replay, use the verified pre-replay archives under
maintenance. Check sha256sum -c SHA256SUMS in the matching directory, validate restoration into
an isolated database first, then restore exactly the archived collections to the gated database
using mongorestore --gzip --archive --drop for each collection. Return any collections listed in
absent.txt to their original absence. Check the old publication control, user counts and migration
markers. The backup is from immediately after earlier migrations, so preserve that ordering.
Re-run the packaged script under the same stopped-writer gate and verify the complete marker
and active path generation before continuing forward recovery. Never restore over later play.
