package lila.threeKingdoms

import reactivemongo.api.WriteConcern
import reactivemongo.core.errors.DatabaseException
import lila.db.dsl.{ *, given }

private[threeKingdoms] object CreationLimits:
  import BSONHandlers.given

  def challenge(coll: Coll, challenge: KingdomChallenge)(using Executor, Scheduler): Fu[Boolean] =
    val user = challenge.creator
    val publicSeek = challenge.openSeek.contains(true)
    // Include users to use the invitations index. A received invitation never costs a creator slot.
    val pending = $doc("users" -> user, "creator" -> user, "status" -> "pending") ++
      (if publicSeek then $doc("openSeek" -> true) else $doc("openSeek" -> $doc("$ne" -> true)))
    admit(coll, user, if publicSeek then 3 else 5)(
      pending ++ $doc("expiresAt" -> $doc("$gt" -> nowInstant))
    )(_.insert.one(challenge).void)

  def computer(coll: Coll, game: KingdomGame)(using Executor, Scheduler): Fu[Boolean] =
    require(game.source == "computer" && game.userIds.size == 1)
    val user = game.userIds.head
    admit(coll, user, 5)($doc("users" -> user, "source" -> "computer", "finished" -> false))(
      _.insert.one(game).void
    )

  // A count and two distinct inserts can all succeed against the same snapshot. Write a shared
  // revision before inserting so competing transactions for this creator have to recheck capacity.
  // Fixed buckets bound storage without retaining account IDs. Only the live records determine usage.
  private def admit(coll: Coll, user: UserId, limit: Int)(active: => Bdoc)(
      insert: Coll => Funit
  )(using Executor, Scheduler): Fu[Boolean] =
    val bucket = Math.floorMod(user.value.hashCode, 4096)
    def attempt(retry: Int): Fu[Boolean] =
      coll.db
        .startSession()
        .flatMap: session =>
          val result = session
            .startTransaction(
              Some(WriteConcern(WriteConcern.Majority, j = true, fsync = false, wtimeout = Some(10000)))
            )
            .flatMap: tx =>
              val records: Coll = tx.collection(coll.name)
              val revisions: Coll = tx.collection("three_kingdoms_creation")
              records
                .find(active, $id(true).some)
                .cursor[Bdoc]()
                .list(limit)
                .flatMap: rows =>
                  val save =
                    if rows.size >= limit then fuFalse
                    else
                      revisions.update
                        .one($id(bucket), $inc("revision" -> 1L), upsert = true)
                        .flatMap(_ => insert(records))
                        .inject(true)
                  save.flatMap(created => tx.commitTransaction().inject(created))
          result.transformWith:
            case scala.util.Success(created) => session.endSession().inject(created)
            case scala.util.Failure(error) =>
              session
                .abortTransaction()
                .recover { case _ => session }
                .flatMap(_.endSession())
                .flatMap: _ =>
                  error match
                    // Lock timeout or write conflict, including simultaneous first use of a bucket.
                    case e: DatabaseException
                        if retry < 6 && e.code.exists(code => code == 24 || code == 112) =>
                      lila.common.LilaFuture.delay((10L << retry).millis)(attempt(retry + 1))
                    case _ => fufail(error)
    attempt(0)
