#!/bin/sh
# Run only under push-local-live's writer gate, using the new staged application.
set -eu
umask 077
mongo() { docker compose exec -T mongo mongosh --quiet lichess "$@"; }
replay() {
  docker compose run --rm -T --no-deps --entrypoint java lila -cp '/lila/lib/*' \
    lila.app.mashup.VariantProductMigration "$1" mongodb://mongo:27017/lichess lichess
}
state() { mongo --eval "print(db.schema_migration.findOne({_id:'variant_product_v1'})?.state ?? 'missing')"; }
indexes() {
  mongo --eval '
    db.variant_stats.createIndex({variant:1,mean:-1,user:1},{name:"variant_leaders",partialFilterExpression:{games:{$gt:0}}});
    db.variant_stats.createIndex({user:1},{name:"variant_profile"});
    db.variant_result.createIndex({variant:1,eligible:1,at:1,_id:1},{name:"variant_replay"});
    db.variant_result.createIndex({users:1,variant:1},{name:"variant_invalidation"});
    db.game5.createIndex({"xg.ruleset":1,variantStats:1,s:1,co:1},{name:"variant_settlement"});
    for (const index of db.user_perf.getIndexes()) {
      if (Object.keys(index.key).some(key => /^ranks\.(manchu|threeKingdoms)(Correspondence)?\./.test(key)))
        db.user_perf.dropIndex(index.name);
    }
  '
}
case "$(state)" in
  complete) indexes; echo 'Variant product migration already complete'; exit 0 ;;
  missing) ;;
  *) echo 'Unexpected variant product migration state; writers must stay stopped' >&2; exit 1 ;;
esac
replay preview
backup=$(mktemp -d "${PWD}-variant-product-v1.XXXXXXXX")
touch "$backup/collections-absent-before-replay.txt"
for collection in game5 three_kingdoms_game three_kingdoms_challenge user_perf user4 pref schema_migration variant_result variant_stats variant_estimate_state variant_invalidation; do
  case "$(mongo --eval "print(db.getCollectionInfos({name:'$collection'}).length)")" in
    0) echo "$collection" >> "$backup/collections-absent-before-replay.txt"; continue ;;
    1) ;;
    *) echo "Cannot verify collection $collection" >&2; exit 1 ;;
  esac
  docker compose exec -T mongo mongodump --quiet --db lichess --collection "$collection" \
    --archive --gzip > "$backup/$collection.archive.gz"
  gzip -t "$backup/$collection.archive.gz"
done
(cd "$backup" && sha256sum ./*.archive.gz collections-absent-before-replay.txt > SHA256SUMS && sha256sum -c SHA256SUMS)
echo "Verified original data for recovery: $backup"
touch "${PWD}-variant-product-v1.pending"
replay apply
test "$(state)" = complete
indexes
