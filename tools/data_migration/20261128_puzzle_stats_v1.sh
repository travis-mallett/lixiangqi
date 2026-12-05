#!/bin/sh
# Run only under push-local-live's writer gate, using the new staged application.
set -eu
umask 077
mongo() { docker compose exec -T mongo mongosh --quiet lichess "$@"; }
replay() {
  docker compose run --rm -T --no-deps --entrypoint java lila -cp '/lila/lib/*' \
    lila.puzzle.PuzzleStatsMigration "$1" mongodb://mongo:27017/lichess lichess
}
state() { mongo --eval "print(db.schema_migration.findOne({_id:'puzzle_stats_v1'})?.state ?? 'missing')"; }
case "$(state)" in
  complete) echo 'Puzzle stats migration already complete'; exit 0 ;;
  missing) ;;
  *) echo 'Unexpected puzzle stats migration state; writers must stay stopped' >&2; exit 1 ;;
esac
replay preview
backup=$(mktemp -d "${PWD}-puzzle-stats-v1.XXXXXXXX")
touch "$backup/collections-absent-before-replay.txt"
for collection in history4 puzzle2_user_stats schema_migration; do
  case "$(mongo --eval "print(db.getCollectionInfos({name:'$collection'}).length)")" in
    0) echo "$collection" >> "$backup/collections-absent-before-replay.txt"; continue ;;
    1) ;;
    *) echo "Cannot verify collection $collection" >&2; exit 1 ;;
  esac
  docker compose exec -T mongo mongodump --quiet --db lichess --collection "$collection" \
    --archive --gzip > "$backup/$collection.archive.gz"
  gzip -t "$backup/$collection.archive.gz"
done
(
  cd "$backup"
  set -- collections-absent-before-replay.txt
  for archive in ./*.archive.gz; do
    [ -e "$archive" ] && set -- "$@" "$archive"
  done
  sha256sum "$@" > SHA256SUMS
  sha256sum -c SHA256SUMS
)
echo "Verified original data for recovery: $backup"
touch "${PWD}-puzzle-stats-v1.pending"
replay apply
test "$(state)" = complete
