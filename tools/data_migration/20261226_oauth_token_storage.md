# Remove redundant OAuth bearer fields

Install the release containing the digest-only token writer everywhere before this one-time conversion. The new reader handles both record shapes. Existing personal, classroom, bot, OAuth and native grants retain their original IDs, scopes and expiration values. A missing expiration stays missing. No change to sessions, passwords or signing keys is required.

## Prepare a private window

Coordinate a maintenance pause. Close ingress and quiesce all writers to the token collection, including application replicas, gateways, background jobs and tools that update last-use times. Keep MongoDB available. Confirm that the intended primary and database name are in the protected `MONGODB_URI` environment variable. Do not put credentials in arguments or logs. Check upcoming natural token expirations and allow time for the scan and verification between them. Leave the TTL index and expiry dates unchanged. A concurrent write or a TTL removal can invalidate the comparison and requires investigation.

Use the matching release checkout on an operator-only Linux host with Python 3.12. The shared snapshot dependencies are pinned in `title-requirements.txt`. Supply absolute canonical private locations on durable storage outside source trees, workspaces, release folders, builds and temporary storage. The paths below are examples. Provision the parent directories and an independent key mount first. Allow room for the complete token collection plus a separate recovery rehearsal. Restrict access to the operating account.

```sh
set -eu
umask 077
cd tools/data_migration
python3.12 -m venv /opt/maintenance/token-venv
PY=/opt/maintenance/token-venv/bin/python
"$PY" -m pip install --require-hashes -r title-requirements.txt
TOOL=20261226_oauth_token_storage.py
ROOT=/mnt/private-backups/oauth
KEY=/mnt/private-keys/oauth.key
mkdir -m 700 "$ROOT"
"$PY" -c 'import os,sys
with open(sys.argv[1],"xb") as out:
    out.write(os.urandom(32))' "$KEY"
```

Secure an independently recoverable copy of the key separately from the archive. On a retry reuse the original root and key. Never regenerate an existing key or overwrite an archive.

## Preview, apply and verify

```sh
"$PY" "$TOOL" preview
```

Preview reads the collection UUID, options, indexes and raw documents in ID order. It reports counts, fingerprints and a confirmation digest without printing credentials. Confirm the database and compare the total and affected counts with an independent read. A record whose redundant field does not match its ID or whose BSON cannot be preserved stops the operation. Investigate such a record privately. Never change the ID to make a preview succeed. If `affected` is zero and the before and after fingerprints agree, there is nothing to convert. Otherwise use the exact `confirmation` value while writers remain paused.

```sh
CONFIRM='<preview confirmation>'
"$PY" "$TOOL" apply --offline --confirm "$CONFIRM" --backup-root "$ROOT" --key-file "$KEY"
BACKUP='<absolute directory printed after Verified original backup>'
(cd "$BACKUP" && sha256sum --check SHA256SUMS)
"$PY" "$TOOL" verify --backup "$BACKUP" --key-file "$KEY"
"$PY" "$TOOL" preview
```

A modifying run first writes a new `$ROOT/oauth-tokens-<UTC>-<UUID>/source.enc` and `SHA256SUMS`. The authenticated encrypted stream contains the full original BSON including every original bearer field, options and index descriptions. Creation checks SHA-256, decrypts the stream through its authenticated end marker, verifies the original fingerprint and rechecks the source and plan before updating anything. Keep every attempt, manifest and recovery key intact. The tool never overwrites, cleans, expires or deletes a backup.

The only mutation is a majority-acknowledged `$unset` of the top-level `plain` field where present in `oauth2_access_token`. Verification reads and authenticates the archive again. It checks the collection identity, an unchanged count, zero remaining top-level fields and an exact match with the expected BSON and metadata fingerprint. Expect a second preview to show zero affected and matching fingerprints. Record the release commit, location and counts privately. Confirm an existing signed-in client and an independent non-expiring grant still work in a controlled rehearsal. Resume ingress only after verification succeeds. Keep traffic for a web token creation and its immediate redirect on the same application instance during the five-second display window.

## Recovery

On failure keep writers paused. If an original backup was reported, assume the update could have applied partially. Never use a partial conversion as the original. Retain the first verified snapshot. Check the cause, preserve the current state separately and rehearse recovery into an empty, isolated database. The following command needs no live database connection and refuses an existing destination. Use an existing private parent outside the backup tree.

```sh
RECOVERY=/mnt/private-recovery/oauth-rehearsal
"$PY" "$TOOL" extract --backup "$BACKUP" --key-file "$KEY" --out "$RECOVERY"
```

Treat the extracted BSON as credentials. Use MongoDB Database Tools with `$RECOVERY/mongo/oauth2_access_token.bson` and its matching `.metadata.json` to restore into an empty isolated namespace. Compare IDs, counts, digests, expiration presence and values, indexes and scopes before approving any recovery. Verify the original data offline before natural expiration can change the rehearsal copy. A restored collection gets a new UUID, so use a fresh preview and compare its before fingerprint to the original preview. Never overwrite newer token activity or restore revoked grants. Prefer repairing the current writer and resuming from a verified state. An older binary can require the former field for token listings and cannot reconstruct newly issued credentials. Do not roll it back blindly.

Run the fixture suite with `python -m unittest tools.data_migration.tests.test_oauth_token_storage -v` at the repository root using an isolated `LIXIANGQI_MIGRATION_TEST_URI`. The tests use fresh synthetic databases.
