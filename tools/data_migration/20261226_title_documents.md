# Move title pictures into private application records

Run this once during a maintenance window. Use the server checkout matching the release. Install the release files first. Hold both old and new application processes, Picfit, scheduled cleanup and other writers offline, and keep ingress closed until verification succeeds. Leave MongoDB and Redis available to the operator. The ordinary release wrapper does not perform this conversion or enforce this pause.

The only live replacements are the two picture fields of `title_request`. An active picture becomes `{at: <date>, bytes: <JPEG binary>}` inside the same request. The reference date is the newest status date. Links older than 31 days at UTC midnight are removed. IDs, user IDs, form fields, decisions, awards and history remain unchanged. Picfit entries with another reference keep their public files, cache and other references. Review the shared count before proceeding. These files are already used in other content. No account or session collection is written.

## Prepare

Use Python 3.12 on a private Linux maintenance host with access to the mounted Picfit volume, the intended application database and Picfit Redis database 3. Supply `MONGODB_URI` including the database name and `PICFIT_REDIS_URI` ending in `/3` through the protected operator environment. Do not put credentials into commands or logs. Confirm the two collections exist, the service endpoints refer to the same site, and the volume contains the matching flat `originals/` and `cache/` directories. Confirm that the current service uses prefix `picfit:`, cascade deletion and unsharded cache paths.

Use operator-selected absolute paths on durable storage outside Git, the image volume, release directories, build directories and temporary storage. The examples assume dedicated mounts. Restrict the backup root and key directory to the operating account. Preserve the key separately and confirm a second authorized operator can recover it. Use a fresh key file name and exclusive creation. Allow space for both complete collections, indexes, the entire image volume, all Picfit Redis dumps, and a separate recovery rehearsal.

```sh
set -eu
umask 077
cd tools/data_migration
python3.12 -m venv /opt/maintenance/title-venv
PY=/opt/maintenance/title-venv/bin/python
"$PY" -m pip install --require-hashes -r title-requirements.txt
TOOL=20261226_title_documents.py
V=/mnt/picfit-data
ROOT=/mnt/private-backups/title
KEY=/mnt/private-keys/title.key
mkdir -m 700 "$ROOT"
"$PY" -c 'import os,sys
with open(sys.argv[1],"xb") as out:
    out.write(os.urandom(32))' "$KEY"
```

Reuse the existing root and key on retries. Never regenerate a recovery key at an existing path.

## Inspect, convert and verify

The candidates command lists original files whose canonical content IDs are absent from both collections. Redirect this private inventory to a new file. A missing row alone cannot identify a document. Compare each candidate with independent records of former title uploads and still-used public content. Copy only confirmed retired entries, including the exact digest and two spaces, into a separate approval file. If there is no proof, leave the line out. An empty approval file preserves every ambiguous original. Keep both files private.

```sh
set -C
"$PY" "$TOOL" candidates --volume "$V" > "$ROOT/candidates.txt"
touch "$ROOT/approved.txt"
# Review the inventory privately and edit approved.txt before continuing.
"$PY" "$TOOL" preview --volume "$V" --approved "$ROOT/approved.txt"
```

Preview reads the source and computes the complete expected state without changing it. Review all counts including shared and unclassified media. An unknown reference, invalid layout, missing active original, malformed picture or inconsistent child path must be resolved before conversion. If the UTC date or any input changes, repeat preview. Use the exact `confirmation` digest from that run.

```sh
CONFIRM='<preview confirmation>'
"$PY" "$TOOL" apply --offline --volume "$V" --approved "$ROOT/approved.txt" \
  --backup-root "$ROOT" --key-file "$KEY" --confirm "$CONFIRM"
BACKUP='<absolute directory printed after Verified original backup>'
(cd "$BACKUP" && sha256sum --check SHA256SUMS)
"$PY" "$TOOL" verify --volume "$V" --backup "$BACKUP" --key-file "$KEY"
```

Each attempt creates a new `$ROOT/title-documents-<UTC>-<UUID>/` containing `source.enc` and `SHA256SUMS`. The authenticated libsodium stream preserves the raw BSON of both collections, their collection options and indexes, all original and cache bytes, and every prefixed Redis key, dump and absolute expiration. Before the first mutation, the tool syncs the files, verifies the archive SHA-256, decrypts every record, checks the authenticated end marker and compares the restored source digest with a fresh scan. Keep every backup intact indefinitely until the maintainer makes a separate retention decision. The tool never replaces, expires, edits or removes a backup.

The tool writes and reads back active pictures before retiring source files. It follows the pinned Picfit revision `2e3fe9b0e2c33648dfec8786952e75681bd51856` from the original file name to the Redis children set, then each child key and derivative. Unrelated Redis keys are untouched. Files without reliable ownership evidence and derivatives with no traceable parent stay in place. Investigate missing cache indexes separately. No whole-volume or database flush is appropriate. Invalidate any independently configured external cached copies of retired URLs through the site's normal operator procedure.

Verification compares the exact expected state of the collections, index metadata, files, and prefixed Redis data, and rejects any remaining legacy picture link. Validate an in-flight application and a public image with a local rehearsal first. Reopen only after the independent verify command succeeds. Keep the receipt directory and commit SHA in the private release record. A completed run can be previewed again with an empty approvals file. Expect zero conversions and equal before and after fingerprints.

## Failure and recovery

On any error, keep writers and traffic stopped. A failed backup check authorizes no mutation. If a verified backup was printed, assume partial changes are possible. Do not retry a partially applied conversion against an uncertain source. Retain the first snapshot, protect the current state separately and recover in isolation. The old build requires the original data format.

```sh
RECOVERY=/mnt/private-recovery/title-rehearsal
"$PY" "$TOOL" extract --backup "$BACKUP" --key-file "$KEY" --out "$RECOVERY"
```

Use a new recovery path with an existing private parent. Extraction verifies the archive first and refuses existing output. Treat all extracted files as sensitive. Restore `mongo/*.bson` with the matching `.metadata.json` files using MongoDB Database Tools into an empty isolated database. Copy `images/originals` and `images/cache` into corresponding empty service-owned directories, creating an empty directory if no files were present. In an empty isolated Redis database 3, stream `picfit-redis.bson` with PyMongo's `bson.decode_file_iter`. Restore each binary `key` and `dump` using Redis RESTORE. Use TTL zero for `expires == -1`, otherwise use ABSTTL with the saved Unix milliseconds for keys still valid. Do not replace unrelated keys.

Compare counts, index definitions, original image hashes, cache lookups and request IDs against the captured source. Rehearse conversion again from the recovered copy. Before reopening, either use the validated converted state with the new build or the validated original state with the old build. If writes have resumed since capture, preserve those writes and reconcile affected records individually using both snapshots. Never roll back the whole database over later user activity.

Fixture checks use `python -m unittest tools.data_migration.tests.test_title_documents -v` from the repository root with isolated `LIXIANGQI_MIGRATION_TEST_URI` and `LIXIANGQI_MIGRATION_REDIS_TEST_URI` services. Tests create a unique database and Redis prefix.
