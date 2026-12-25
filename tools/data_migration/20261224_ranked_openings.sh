#!/bin/sh
# Invoked by push-local-live after stopping writers, using the staged server.
set -eu
umask 077
mongo() { docker compose exec -T mongo mongosh --quiet lichess "$@"; }
state() { mongo --eval "print(db.schema_migration.findOne({_id:'ranked_openings_v1'})?.state ?? 'missing')"; }
repair() {
  docker compose run --rm -T --no-deps --entrypoint java lila -cp '/lila/lib/*' \
    lila.app.mashup.RankedOpeningMigration "$1" mongodb://mongo:27017/lichess lichess
}

case "$(state)" in
  complete) echo 'Ranked opening repair already complete'; exit 0 ;;
  missing) ;;
  *) echo 'Unknown ranked opening repair state. Keep writers stopped.' >&2; exit 1 ;;
esac
repair preview
backup=$(mktemp -d "${PWD}-ranked-openings-v1.XXXXXXXX")
echo "Archiving original game and account records in $backup"
touch "$backup/absent.txt"
for collection in game5 user4 user_perf crosstable2 matchup three_kingdoms_game variant_result variant_stats schema_migration; do
  case "$(mongo --eval "print(db.getCollectionInfos({name:'$collection'}).length)")" in
    0) echo "$collection" >> "$backup/absent.txt"; continue ;;
    1) ;;
    *) echo "Cannot verify collection $collection" >&2; exit 1 ;;
  esac
  docker compose exec -T mongo mongodump --quiet --db lichess --collection "$collection" \
    --archive --gzip > "$backup/$collection.archive.gz"
  gzip -t "$backup/$collection.archive.gz"
done
(
  cd "$backup"
  sha256sum ./*.archive.gz absent.txt > SHA256SUMS
  sha256sum -c SHA256SUMS
)
echo "Verified recovery archives in $backup"
touch "${PWD}-ranked-openings-v1.pending"
repair apply
test "$(state)" = complete
