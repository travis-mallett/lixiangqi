package lila.puzzle

import lila.db.AsyncColl
import lila.db.dsl.{ *, given }

/** First-submission decisions and earned receipts commit with scoring. Decision keys have a separate prefix
  * so older servers and existing balances count only actual awards.
  */
final class KidsRewards(coll: AsyncColl)(using Executor):

  private[puzzle] def record(db: reactivemongo.api.DB, round: PuzzleRound, qualified: Boolean): Funit =
    val receipts = db.collection[Coll](coll.name.value)
    val id = round.id.toString
    val eligible = qualified && round.firstWin
    for
      decision <- receipts.update.one(
        $id(s"!$id"),
        $doc("$setOnInsert" -> $doc("at" -> nowInstant, "eligible" -> eligible)),
        upsert = true
      )
      _ <- (eligible && decision.upserted.nonEmpty).so:
        receipts.update.one($id(id), $doc("$setOnInsert" -> $doc("at" -> nowInstant)), upsert = true).void
    yield ()

  def earned(userId: UserId): Fu[Long] =
    coll(_.countSel($doc("_id" -> $doc("$regex" -> s"^${userId}:")))).map(_.toLong)

object KidsRewards:
  // The Jiangnan map has fifteen three-solve steps and a final destination.
  // Arrival gifts derive from immutable receipts, so retries and concurrent
  // devices cannot claim them twice. Existing accounts receive them as well.
  private[puzzle] def ingots(coins: Long): Long =
    coins / 3 +
      (if coins >= 15 then 1 else 0) +
      (if coins >= 33 then 3 else 0) +
      (if coins >= 45 then 5 else 0)
