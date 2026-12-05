package lila.history

import chess.Speed
import chess.IntRating
import reactivemongo.api.bson.*
import scalalib.model.Days

import lila.core.perf.UserPerfs
import lila.db.AsyncCollFailingSilently
import lila.db.dsl.{ *, given }

final class HistoryApi(
    withColl: AsyncCollFailingSilently,
    userApi: lila.core.user.UserApi,
    cacheApi: lila.memo.CacheApi
)(using Executor)
    extends lila.core.history.HistoryApi:

  import History.given

  lila.common.Bus.sub[lila.core.user.UserDelete]: del =>
    withColl(_.delete.one($id(del.id)).void)

  def addPuzzle(
      user: User,
      completedAt: Instant,
      perf: lila.core.perf.Perf,
      objective: Option[(lila.core.history.PuzzleObjective, lila.core.perf.Perf)] = None,
      db: Option[reactivemongo.api.DB] = None
  ): Funit =
    def write(coll: Coll): Funit =
      val days = HistoryApi.daysBetween(user.createdAt, completedAt)
      val sets =
        (s"puzzle.$days" -> $int(perf.intRating)) ::
          objective.map((obj, objPerf) => s"${obj.historyField}.$days" -> $int(objPerf.intRating)).toList
      coll.update
        .one(
          $id(user.id),
          $doc("$set" -> $doc(sets)),
          upsert = true
        )
        .void
    db.fold(withColl(write))(transaction => withColl.inTransaction(transaction)(write))

  def add(user: User, game: Game, perfs: UserPerfs): Funit = withColl: coll =>
    val isStd = game.ratingVariant.standard
    val changes = List(
      isStd.option("standard" -> perfs.standard),
      (isStd && game.speed == Speed.UltraBullet).option("ultraBullet" -> perfs.ultraBullet),
      (isStd && game.speed == Speed.Bullet).option("bullet" -> perfs.bullet),
      (isStd && game.speed == Speed.Blitz).option("blitz" -> perfs.blitz),
      (isStd && game.speed == Speed.Rapid).option("rapid" -> perfs.rapid),
      (isStd && game.speed == Speed.Classical).option("classical" -> perfs.classical),
      (isStd && game.speed == Speed.Correspondence).option("correspondence" -> perfs.correspondence)
    ).flatten.map: (k, p) =>
      k -> p.intRating
    val days = daysBetween(user.createdAt, game.movedAt)
    coll.update
      .one(
        $id(user.id),
        $doc("$set" -> $doc(changes.map: (perf, rating) =>
          (s"$perf.$days", $int(rating)))),
        upsert = true
      )
      .void

  // used for rating refunds
  def setPerfRating(user: User, perf: PerfKey, rating: IntRating): Funit = withColl: coll =>
    val days = daysBetween(user.createdAt, nowInstant)
    coll.update
      .one(
        $id(user.id),
        $set(s"$perf.$days" -> $int(rating))
      )
      .void

  private def daysBetween(from: Instant, to: Instant): Int =
    HistoryApi.daysBetween(from, to)

  def get(userId: UserId): Fu[Option[History]] = withColl(_.one[History]($id(userId)))

  def ratingsMap[U: UserIdOf](user: U, perf: PerfKey): Fu[RatingsMap] =
    withColl(_.primitiveOne[RatingsMap]($id(user.id), perf.value).dmap(~_))

  def puzzleHistory(
      user: User,
      perf: lila.core.perf.Perf,
      matePerf: Option[lila.core.perf.Perf] = None,
      tacticPerf: Option[lila.core.perf.Perf] = None
  ): Fu[lila.core.history.PuzzleHistory] =
    import lila.core.history.{ PuzzleHistory, PuzzleObjective }
    withColl:
      _.one[Bdoc](
        $id(user.id),
        $doc(
          "puzzle" -> true,
          PuzzleObjective.Mate.historyField -> true,
          PuzzleObjective.Tactic.historyField -> true
        )
      ).map: docOpt =>
        def toPoints(field: String, fallbackPerf: Option[lila.core.perf.Perf]): List[(String, Int)] =
          val ratings = ~docOpt.flatMap(_.getAsOpt[RatingsMap](field))
          if ratings.nonEmpty then
            ratings.map((offset, rating) => user.createdAt.plusDays(offset).date.toString -> rating.value)
          else
            fallbackPerf
              .filter(_.nb > 0)
              .flatMap(p => p.latest.map(t => t.toString.take(10) -> p.intRating.value))
              .toList
        PuzzleHistory(
          overall = toPoints("puzzle", perf.some),
          mate = toPoints(PuzzleObjective.Mate.historyField, matePerf),
          tactic = toPoints(PuzzleObjective.Tactic.historyField, tacticPerf)
        )

  def progresses(
      users: List[lila.core.user.WithPerf],
      perfKey: PerfKey,
      days: Days
  ): Fu[List[PairOf[IntRating]]] =
    withColl:
      _.optionsByOrderedIds[Bdoc, UserId](
        users.map(_.id),
        $doc(perfKey.value -> true).some
      )(_.getAsTry[UserId]("_id").get).map { hists =>
        import History.ratingsReader
        users.zip(hists).map { (user, doc) =>
          val current = user.perf.intRating
          val previousDate = daysBetween(user.createdAt, nowInstant.minusDays(days.value))
          val previous =
            doc
              .flatMap(_.child(perfKey.value))
              .flatMap(ratingsReader.readOpt)
              .fold(current): hist =>
                hist.foldLeft(hist.headOption.fold(current)(_._2)):
                  case (_, (d, r)) if d < previousDate => r
                  case (acc, _) => acc
          previous -> current
        }
      }

  def lastWeekTopRating(user: UserId, perf: PerfKey): Fu[IntRating] = lastWeekTopRatingCache.get(user -> perf)

  private val lastWeekTopRatingCache = cacheApi[(UserId, PerfKey), IntRating](1024, "lastWeekTopRating"):
    _.expireAfterAccess(20.minutes).buildAsyncFuture: (userId, perf) =>
      userApi
        .withIntRatingIn(userId, perf)
        .orFail(s"No such user: $userId")
        .flatMap: (user, currentRating) =>
          val firstDay = daysBetween(user.createdAt, nowInstant.minusWeeks(1))
          val days = (firstDay to (firstDay + 6)).toList
          val project = $doc:
            ("_id" -> BSONBoolean(false)) :: days.map: d =>
              s"$perf.$d" -> BSONBoolean(true)
          withColl(_.find($id(user.id), project.some).one[Bdoc].map {
            _.flatMap:
              _.child(perf.value).map {
                _.elements.foldLeft(currentRating):
                  case (max, BSONElement(_, BSONInteger(v))) if max < IntRating(v) => IntRating(v)
                  case (max, _) => max
              }
          }).dmap(_ | currentRating)

object HistoryApi:
  def daysBetween(from: Instant, to: Instant): Int =
    lila.core.history.HistoryDays.between(from, to)
