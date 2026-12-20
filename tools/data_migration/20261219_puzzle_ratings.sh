#!/bin/sh
# Called after puzzle-stats-v1 with writers stopped. Share its forward-recovery gate.
set -eu
umask 077
mongo() { docker compose exec -T mongo mongosh --quiet lichess "$@"; }
ratings() {
  docker compose run --rm --no-deps -T --entrypoint python explorer \
    -m tools.data_migration.20261219_puzzle_ratings "$@"
}
replay() {
  docker compose run --rm --no-deps -T --entrypoint java lila \
    -cp '/lila/lib/*' lila.puzzle.PuzzleRatingReplay "$@"
}
state() {
  mongo --eval "print(db.schema_migration.findOne({_id:'puzzle_ratings_2470_v1'})?.state ?? 'missing')"
}
case "$(state)" in
  complete) echo 'Puzzle rating replay already complete'; exit 0 ;;
  missing) ;;
  *) echo 'Incomplete puzzle rating migration. Keep writers stopped and use the original backup.' >&2; exit 1 ;;
esac

backup=$(mktemp -d "${PWD}-puzzle-ratings-v1.XXXXXXXX")
echo "Puzzle ratings recovery directory: $backup"
ratings export > "$backup/input.tsv"
digest=$(sha256sum "$backup/input.tsv")
digest=${digest%% *}
replay < "$backup/input.tsv" > "$backup/replay.txt"
ratings check --digest "$digest" < "$backup/replay.txt"

touch "$backup/absent.txt"
for name in schema_migration user_perf history4 activity2 puzzle2_puzzle puzzle2_round puzzle2_user_stats puzzle2_path puzzle2_publication; do
  case "$(mongo --eval "print(db.getCollectionInfos({name:'$name'}).length)")" in
    0) echo "$name" >> "$backup/absent.txt"; continue ;;
    1) ;;
    *) echo "Cannot inspect $name" >&2; exit 1 ;;
  esac
  docker compose exec -T mongo mongodump --quiet --db lichess --collection "$name" \
    --archive --gzip > "$backup/$name.archive.gz"
  gzip -t "$backup/$name.archive.gz"
done
(
  cd "$backup"
  sha256sum absent.txt input.tsv replay.txt ./*.archive.gz > SHA256SUMS
  sha256sum -c SHA256SUMS
)
printf '%s\n' "$backup" >> "${PWD}-puzzle-stats-v1.pending"
ratings apply --digest "$digest" < "$backup/replay.txt"
replay paths mongodb://mongo:27017/lichess lichess
ratings finish
test "$(state)" = complete
