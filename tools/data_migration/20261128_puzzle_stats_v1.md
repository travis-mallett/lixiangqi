# Puzzle stats and split rating history migration

The deployment writer gate runs `20261128_puzzle_stats_v1.sh` with the new
staged server before enabling writers. It first runs `PuzzleStatsMigration preview`
to validate existing puzzle rounds and replay per-user checkmate vs. tactic
Glicko-2 ratings and precomputed win-rate counters in memory without writing.

The wrapper then dumps every collection it will modify (`history4`,
`puzzle2_user_stats`, and `schema_migration`) into a sibling directory named
`*-puzzle-stats-v1.*`, verifies the gzip archives and `SHA256SUMS` manifest,
records any collection that did not exist before replay in
`collections-absent-before-replay.txt`, and touches the deployment pending marker.

`PuzzleStatsMigration apply` runs in a single majority transaction:

- Inserts precomputed `puzzle2_user_stats` documents (`matePerf`, `tacticPerf`,
  and deduplicated first-attempt win-rate counters for `mix`, visible `themes`,
  subcategories `categories`, and major `sections`).
- Updates only `puzzleMate` and `puzzleTactic` inside `history4` without
  overwriting existing `history4.puzzle` or `user_perf.puzzle`.
- Verifies all written counts and document contents before recording
  `schema_migration._id = "puzzle_stats_v1", state = "complete"`.

Subsequent deployments see `state == complete` and exit 0 immediately.

## Recovery

Keep all application writers stopped during recovery. The deployment recovery
path reruns `migrations/puzzle-stats-v1.sh` forward with the staged release and
does not roll back to an older writer while the pending marker is present.

If a faulty migration requires restoring original data, use the recorded backup
directory printed during deployment:

1. Verify `sha256sum -c SHA256SUMS` inside the backup directory while writers remain stopped.
2. Restore every archived `.archive.gz` collection with `mongorestore --drop`.
3. Drop only collections listed in `collections-absent-before-replay.txt` (typically
   `puzzle2_user_stats`) after confirming the target database.
4. Fix the migration, rerun `preview` against the intact originals, and redeploy.

## Deployment ordering

Deploy the migrated website server and frontend assets first (running this
migration under the writer gate), then release the matching `lixiangqi-mobile`
update. Older mobile binaries remain compatible because `"themes"` is preserved
in the `/training/themes` JSON response alongside the new `"sections"` array.
