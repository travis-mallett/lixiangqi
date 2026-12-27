# Complete historical account erasure

Run this once during a maintenance pause using the release containing the new account, title document and messaging code. First finish and verify the title document conversion in [the title storage guide](20261226_title_documents.md). Preserve its backup. Run this step separately from all other conversions. The release scripts do not run this step. Keep ingress closed, stop all app replicas, the socket service, scanners and other writers, and keep the database primary available. Account for TTL cleanup, index builds and scheduled maintenance. The database must stay stable through verification.

The tool selects completed deletions with a BSON deletion date, a creation date, no pending request and no active flag. It stops on conflicting account states, unexpected moderation marks, or a legacy title file reference on a selected account. Check the database name independently. A disabled account without a deletion date is outside the conversion. A temporary play restriction is insufficient to retain an address. For historical accounts with a lasting moderation mark (boost, engine, troll or alt), the tool preserves email, security and moderation records. No attempt is made to infer an unrecorded erasure override.

The tool preserves account IDs, games, ratings, tokens, active accounts, held and restricted attachments, peer-authored messages and media, direct routing keys and historical group audiences. It clears deleted authors' message bodies, revisions containing text, structured payloads, quotes in replies, reactions, votes, previews, notifications and group roles. Surviving group members retain administration. It also removes the deleted user's unprotected uploads, title requests, classroom records and personal notes. Full deletions clear email fields, security rows and notes on that user.

## Prepare

Use the operator's protected environment to set `MONGODB_URI` with the intended database name. Never put its value on a command line. Use a primary with majority read and journaled majority write support. Allow read access to metadata and the collections listed in the preview. Grant writes only to the affected collections for the apply step. Use a private, durable filesystem outside Git, release paths, builds and temporary directories with room for **all** original collections, metadata, and a separate recovery rehearsal. Prepare the private parent directories and a separate recovery key mount first.

```sh
set -eu
umask 077
cd tools/data_migration
python3.12 -m venv /opt/maintenance/erasure-venv
PY=/opt/maintenance/erasure-venv/bin/python
"$PY" -m pip install --require-hashes -r title-requirements.txt
TOOL=20261226_account_erasure.py
ROOT=/mnt/private-backups/account-erasure
KEY=/mnt/private-keys/account-erasure.key
mkdir -m 700 "$ROOT"
"$PY" -c 'import os,sys
with open(sys.argv[1],"xb") as out:
    out.write(os.urandom(32))' "$KEY"
```

Substitute canonical absolute paths owned by the operator. Keep a separate, independently recoverable copy of the key. Reuse the original key and backup root for retries. Do not regenerate a key or overwrite existing data.

## Read-only preview

```sh
"$PY" "$TOOL" preview
```

Compare the collection list and original counts to the intended database. The inventory covers `user4`, `msg_msg`, `msg_thread`, `msg_group`, `msg_organization`, `notify`, `ugc_attachment`, `title_request`, `clas_invite`, `clas_login`, `clas_clas`, `clas_student`, `note` and `security`. Unused collections may be absent. Investigate missing collections, unexpected counts or retained marks before applying. Check the totals for completed and full deletions and each collection's update and removal counts. No changes are necessary when both fingerprints agree and the update and removal counts are all zero.

## Apply and verify offline

Use the exact confirmation digest from the reviewed preview. Keep the backup path as soon as it is printed, even if a later step fails.

```sh
CONFIRM='<confirmation from preview>'
"$PY" "$TOOL" apply --offline --confirm "$CONFIRM" --backup-root "$ROOT" --key-file "$KEY"
BACKUP='<absolute path printed after Verified intact original backup>'
(cd "$BACKUP" && sha256sum --check SHA256SUMS)
"$PY" "$TOOL" verify --backup "$BACKUP" --key-file "$KEY"
"$PY" "$TOOL" preview
```

Every modifying run creates a new `$ROOT/account-erasure-<UTC>-<UUID>/source.enc` and `SHA256SUMS`. The archive includes the original BSON for every row of every inventoried collection, including all private fields, index specifications and collection options. Before the first write the tool verifies the manifest, decrypts and authenticates every record, verifies the original fingerprint and compares the entire plan again. Every write matches the original row. The post-check compares collection identities and the expected fingerprint of every resulting row and index, then proves another pass would change nothing. Expect zero further changes. Keep every archive, manifest and key intact for the maintainer. The tool has no retention or cleanup step.

Record the release, private locations, counts and verification result. Check a synthetic conversation, group and classroom in the release environment before restoring traffic. Keep closed accounts disabled. Do not roll back to code that could expose erased data.

## Recovery

If any check fails, keep all writers stopped. A failed apply can leave a partial conversion. Preserve that state separately and use the first verified pre-change snapshot as the recovery source. Never promote a partial run to the original. Use a new private directory under an existing private parent outside the backup tree.

```sh
RECOVERY=/mnt/private-recovery/account-erasure-rehearsal
"$PY" "$TOOL" extract --backup "$BACKUP" --key-file "$KEY" --out "$RECOVERY"
```

Extraction requires no database connection. Treat the results as sensitive. Restore the matching `.bson` and `.metadata.json` files under `$RECOVERY/mongo` with MongoDB Database Tools into an empty isolated database. Compare original counts, collection options, indexes, accounts, messages and binary fields with the reviewed preview and the snapshot. Restored collections have fresh UUIDs. Rehearse a corrected conversion on this copy and verify the invariants before arranging an operator-approved recovery. Never overwrite newer activity. Retain every backup and keep the key separate.

## Local verification

With dedicated test databases, run `python -m unittest tools.data_migration.tests.test_account_erasure -v` from the project root with `LIXIANGQI_MIGRATION_TEST_URI` set. After staging the server, exercise its real queue with `python tools/attachment_scanner/tests/account_erasure.py --mongo-port 27291 --redis-port 26402` using isolated loopback services as in the authenticated publication test, including the MongoDB replica set. The latter waits for the normal scheduled worker.
