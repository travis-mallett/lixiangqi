# Variant product migration

The deployment writer gate runs `20261125_variant_product.sh` with the new
staged server before enabling writers. It first validates existing content and
replays eligible results in memory. Unexpected catalogue studies, tournaments
or rich inbox boards stop deployment without deleting content.

The wrapper then dumps every collection it will modify into a sibling directory
named `*-variant-product-v1.*`. It verifies the gzip streams and SHA-256 manifest,
records collections that did not exist, and creates the deployment pending marker.
The application applies the new estimates, statistics and old
rank removal in one majority transaction. The completed schema marker and verified
counts make subsequent deployment runs idempotent. Index creation is repeatable.

Release the matching server and website assets together, then the adult mobile
update. The mobile profile and leaderboard readers depend on the new server
markup. Neither native variant gameplay nor a Kids release is part of this change.

## Recovery

Keep all application writers stopped during recovery. The deployment recovery
path reruns the same migration forward with the same staged code; it does not
restart an older writer against the new schema. Retain the printed backup path
and deployment logs until the release has been verified.

If a faulty implementation requires restoring original data, use the recorded
backup directory, not a newly generated backup. Verify `SHA256SUMS` before restoring.
For each archived collection, restore its gzip archive with `mongorestore --drop`
into the same database while writers remain stopped. Remove only collections
listed in `collections-absent-before-replay.txt`, after checking that the list is
the original manifest and that the database is the intended target. This restores
the original schema marker, games, accounts, preferences and result projections
as a coherent set. Verify the restored counts against the archive metadata.

Correct the migration, rerun its preview against those intact originals, and
rerun the normal deployment writer gate. Do not remove the pending deployment
marker merely to force activation. Preserve the original backup through the
successful replacement release. Restoring production data is an operator action;
this implementation task does not perform a production migration or restoration.

## Verification

`VariantProductMigrationTest` exercises preview without writes, unsupported-content
rejection, exact historical replay, preservation of appearance preferences, retirement of old fields,
preservation of ongoing games and an inert second run on an isolated MongoDB replica.
The deployment suite checks packaging, writer-stop ordering and forward recovery.
The local Windows launcher uses its existing verified preview backup before replay.
