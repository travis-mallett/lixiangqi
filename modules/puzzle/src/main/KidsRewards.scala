package lila.puzzle

import lila.db.AsyncColl
import lila.db.dsl.{ *, given }

/** First-submission decisions and earned receipts commit with scoring. Decision keys have a separate prefix
  * so older servers and existing balances count only actual awards.
  */
final class KidsRewards(coll: AsyncColl)(using Executor):

  // The !user:puzzle decision already identifies a unique first attempt.
  // Course position belongs there, independently of spendable coin receipts.
  def progress(user: UserId, db: Option[reactivemongo.api.DB] = None): Fu[PuzzleCourse.Progress] =
    PuzzleMobileAttempts
      .readWrite(coll, db)(
        _.find($doc("_id" -> $doc("$regex" -> ("^!" + user + ":")), "course" -> $doc("$exists" -> true)))
          .sort($sort.desc("course"))
          .one[Bdoc]
      )
      .map:
        case None => PuzzleCourse.Progress(0, false, false)
        case Some(doc) =>
          val n = doc.int("course").get
          val done = doc.getAsOpt[Boolean]("courseDone").contains(true)
          PuzzleCourse.Progress(
            if done then n else n - 1,
            !done && doc.getAsOpt[Boolean]("hint").contains(true),
            !done && doc.int("courseBP").isDefined
          )

  private[puzzle] def course(
      db: reactivemongo.api.DB,
      user: UserId,
      play: PuzzleCourse.Play,
      bp: Int
  ): Funit =
    val id = "!" + PuzzleRound.Id(user, play.item.id).toString
    val receipts = db.collection[Coll](coll.name.value)
    val fields = $doc("course" -> play.item.no, "courseRev" -> play.item.revision) ++
      (if play.hint then $doc("hint" -> true) else $doc("courseDone" -> play.solved))
    for
      _ <- receipts.update.one(
        $id(id),
        $doc("$set" -> fields, "$setOnInsert" -> $doc("at" -> nowInstant, "eligible" -> false)),
        upsert = true
      )
      _ <- (!play.hint).so(
        receipts.update
          .one($id(id) ++ $doc("courseBP" -> $doc("$exists" -> false)), $set("courseBP" -> bp))
          .void
      )
    yield ()

  private[puzzle] def mobile(
      db: reactivemongo.api.DB,
      client: PuzzleSubmission.Client,
      sol: PuzzleForm.batch.Solution,
      completed: PuzzleFinisher.Completed
  ): Funit =
    if client != PuzzleSubmission.Client.Kids then funit
    else
      // Only a fresh, scored first answer may earn a receipt. A replay, a casual
      // acknowledgement or a retry that merely sets solved cannot grant a coin.
      val scored = completed.firstPerf.exists(_.nb < completed.perf.nb)
      record(
        db,
        completed.round,
        scored && completed.fresh && sol.win.yes && sol.rated.yes && sol.solved.contains(true)
      )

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
