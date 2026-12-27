# Suspend inactive group memberships

Use the release containing the Kid Mode membership checks. Close ingress and pause all application replicas, workers and administration tools that could change `user4` or `msg_group` during the operation. Keep the primary available. Verify that `MONGODB_URI` selects the intended database using a protected environment, without credentials in command arguments. Allow read access to both collections, read access to metadata and write access only to the group collection. Do not run against a live writer.

The application checks account status independently of this conversion. Future Kid Mode changes move that user's roles out of the active roster. This offline step covers accounts that were already in Kid Mode. Active users, their messages, audience lists, media, notifications, previews, direct threads, settings and sign-ins are never deleted or rewritten. The only writes are roster changes in `msg_group`. Leaving Kid Mode requires fresh admission to a group.

## Prepare a private recovery location

Use Python 3.12 on an operator-only Linux machine. Allow room for the full original group collection plus a separate recovery rehearsal. Use canonical absolute private paths on durable storage outside Git, releases, builds, workspaces and temporary folders. Prepare the parents and a separate key mount first. The directories here are examples.

```sh
set -eu
umask 077
cd tools/data_migration
python3.12 -m venv /opt/maintenance/group-venv
PY=/opt/maintenance/group-venv/bin/python
"$PY" -m pip install --require-hashes -r title-requirements.txt
TOOL=20261226_group_membership.py
ROOT=/mnt/private-backups/groups
KEY=/mnt/private-keys/groups.key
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

The preview reports counts of groups, collection identities, a digest of the current Kid Mode account list, the original and expected final fingerprints and a confirmation value. Independently check the counts. Stop for unexpected roster shapes or changes in account state. A database with no `msg_group` collection has no groups to convert. Confirm that independently if the tool refuses a missing collection. If `affected` is zero and both fingerprints agree, there is nothing to do. Otherwise use the exact confirmation value.

```sh
CONFIRM='<preview confirmation>'
"$PY" "$TOOL" apply --offline --confirm "$CONFIRM" --backup-root "$ROOT" --key-file "$KEY"
BACKUP='<absolute directory printed after Verified original backup>'
(cd "$BACKUP" && sha256sum --check SHA256SUMS)
"$PY" "$TOOL" verify --backup "$BACKUP" --key-file "$KEY"
"$PY" "$TOOL" preview
```

Every modifying run creates `$ROOT/group-membership-<UTC>-<UUID>/source.enc` and its `SHA256SUMS`. Before the first database change, the tool verifies the manifest, decrypts and authenticates the encrypted snapshot of the entire original group collection including all BSON, options and index metadata, and rechecks the source. Preserve every attempt, manifest and recovery key intact. Nothing expires, overwrites or removes these backups.

A majority-acknowledged update moves each affected member, administrator or pending applicant to an inactive role record with original positions. It preserves remaining administrators or assigns the first remaining member if necessary. Empty groups remain stored. All other group fields are retained. Verification checks the entire collection against the expected fingerprint including indexes, counts and unaffected records. It also checks account mode and collection identities. Expect a repeat preview to show zero affected. Record the release commit, locations and counts privately. Resume the new version only after successful verification.

## Recovery

On failure keep writers paused. If an original backup was reported, assume the update could have applied partially. Never use a partial conversion as the original. Retain the first verified snapshot. Check the cause, preserve the current state separately and rehearse recovery into an empty, isolated database. The following command needs no live database connection and refuses an existing destination. Use an existing private parent outside the backup tree.

```sh
RECOVERY=/mnt/private-recovery/groups-rehearsal
"$PY" "$TOOL" extract --backup "$BACKUP" --key-file "$KEY" --out "$RECOVERY"
```

Treat the extracted files as private user data. Use MongoDB Database Tools with `$RECOVERY/mongo/msg_group.bson` and matching `.metadata.json` to restore into an empty, isolated namespace. Compare the original counts, indexes, role arrays, previews and custom fields before approving recovery. A restored collection has a new UUID. Compare a fresh preview's initial fingerprint with the original. Never restore over newer activity or re-enable communication for a protected account. Prefer correcting the cause and re-running from a verified state.

Run `python -m unittest tools.data_migration.tests.test_group_membership -v` at the repository root with an isolated `LIXIANGQI_MIGRATION_TEST_URI`. The tests use fresh synthetic databases.
