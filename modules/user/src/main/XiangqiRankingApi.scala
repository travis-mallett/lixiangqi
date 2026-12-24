package lila.user

import reactivemongo.api.bson.*

import lila.core.rank.RankTrackId
import lila.core.rank.RankTrackId.*
import lila.core.perf.Perf
import lila.core.user.{ LightPerf, LightRank }
import lila.db.dsl.{ *, given }
import lila.rating.{ UserPerfs, RankPolicy }

object XiangqiRankingApi:
  val minimumPuzzles = 100

enum XiangqiPersonalRank:
  case Ranked(place: Int, entry: LightRank)
  case Unplayed
  case Ineligible

/** Leaderboards are a projection of the authoritative native rank accounts in user_perf. */
final class XiangqiRankingApi(perfsRepo: UserPerfsRepo, userRepo: UserRepo)(using Executor):

  import UserPerfs.rankPerfHandler

  /** Use the same overall Glicko as the puzzle profile, independently of game ranks. Filtering after each
    * batch keeps ineligible users out without leaving gaps.
    */
  def topPuzzles(nb: Int): Fu[List[LightPerf]] =
    given BSONDocumentReader[(UserId, Perf)] = UserPerfs.idPerfReader(PerfKey.puzzle)
    val batchSize = nb.max(100)
    def loop(skip: Int, found: List[LightPerf]): Fu[List[LightPerf]] =
      perfsRepo.coll
        .find(
          $doc("puzzle.nb" -> $doc("$gte" -> XiangqiRankingApi.minimumPuzzles)),
          $doc("puzzle" -> true).some
        )
        .sort($doc("puzzle.gl.r" -> -1, "puzzle.la" -> -1, "_id" -> 1))
        .skip(skip)
        .cursor[(UserId, Perf)](ReadPref.sec)
        .list(batchSize)
        .flatMap: ranked =>
          userRepo
            .byIdsSecondary(ranked.map(_._1))
            .flatMap: users =>
              val byId = users.filter(u => u.rankable && !u.lame).mapBy(_.id)
              val next = found ::: ranked.flatMap: (id, perf) =>
                byId.get(id).map(u => LightPerf(u.light, PerfKey.puzzle, perf.intRating, perf.progress))
              if next.size >= nb || ranked.size < batchSize then fuccess(next.take(nb))
              else loop(skip + ranked.size, next)
    if nb <= 0 then fuccess(Nil) else loop(0, Nil)

  def top(nb: Int, track: RankTrackId = RankTrackId.xiangqi): Fu[List[LightRank]] =
    if nb <= 0 then fuccess(Nil)
    else
      val batchSize = (nb * 3).max(100)

      def loop(skip: Int, found: List[LightRank]): Fu[List[LightRank]] =
        perfsRepo.coll
          .find(
            $doc(s"ranks.${track.value}.nb" -> $doc("$gt" -> 0)),
            $doc("_id" -> true, s"ranks.${track.value}" -> true).some
          )
          .sort($doc(s"ranks.${track.value}.s" -> -1, s"ranks.${track.value}.la" -> -1, "_id" -> 1))
          .skip(skip)
          .cursor[Bdoc](ReadPref.sec)
          .list(batchSize)
          .flatMap: docs =>
            val ranked = docs.flatMap: doc =>
              for
                id <- doc.getAsOpt[UserId]("_id")
                ranks <- doc.getAsOpt[Bdoc]("ranks")
                perf <- ranks.getAsOpt[lila.core.rank.RankPerf](track.value)
              yield id -> perf
            userRepo
              .byIdsSecondary(ranked.map(_._1))
              .flatMap: users =>
                val byId = users.filter(_.rankable).mapBy(_.id)
                val next = found ::: ranked.flatMap: (id, perf) =>
                  byId
                    .get(id)
                    .map: user =>
                      LightRank(
                        user = user.light,
                        track = track,
                        score = perf.score,
                        rank = RankPolicy(track).catalog.code(perf.score),
                        progress = perf.progress
                      )
                if next.size >= nb || docs.size < batchSize then fuccess(next.take(nb))
                else loop(skip + docs.size, next)

      loop(skip = 0, found = Nil)

  /** The displayed slice together with the exact place of a ranked user. Uses displayed position when
    * available; otherwise counts higher eligible accounts with the same ordering as top.
    */
  def personal(
      user: User,
      displayed: List[LightRank],
      track: RankTrackId = RankTrackId.xiangqi
  ): Fu[XiangqiPersonalRank] =
    if !user.rankable then fuccess(XiangqiPersonalRank.Ineligible)
    else
      displayed.zipWithIndex.find(_._1.user.id == user.id) match
        case Some((entry, index)) => fuccess(XiangqiPersonalRank.Ranked(index + 1, entry))
        case None =>
          perfsRepo
            .byId(user)
            .flatMap: perfs =>
              perfs.rank(track).filter(_.games > 0) match
                case None => fuccess(XiangqiPersonalRank.Unplayed)
                case Some(perf) => personalByCount(user, perf, track)

  private def personalByCount(
      user: User,
      perf: lila.core.rank.RankPerf,
      track: RankTrackId
  ): Fu[XiangqiPersonalRank] =
    val s = s"ranks.${track.value}.s"
    val la = s"ranks.${track.value}.la"
    val newer = perf.latest.fold($doc(la -> $doc("$ne" -> reactivemongo.api.bson.BSONNull)))(date =>
      $doc(la -> $doc("$gt" -> date))
    )
    val equal = perf.latest.fold($doc(la -> reactivemongo.api.bson.BSONNull))(date => $doc(la -> date))
    val higher = $doc(
      s"ranks.${track.value}.nb" -> $doc("$gt" -> 0),
      "$or" -> List(
        $doc(s -> $doc("$gt" -> perf.score.value)),
        $doc(s -> perf.score.value) ++ newer,
        $doc(s -> perf.score.value) ++ equal ++ $doc("_id" -> $doc("$lt" -> user.id))
      )
    )
    val eligible = userRepo.enabledNoBotSelect ++ userRepo.markSelect(lila.core.user.UserMark.rankban)(false)
    perfsRepo.coll
      .aggregateOne(_.sec): framework =>
        import framework.*
        Match(higher) -> List(
          PipelineOperator(
            userRepo.withColl(c =>
              $lookup.simple(
                c,
                "u",
                "_id",
                "_id",
                List($doc("$match" -> eligible), $doc("$project" -> $doc("_id" -> 1)))
              )
            )
          ),
          UnwindField("u"),
          PipelineOperator($doc("$count" -> "n"))
        )
      .map: doc =>
        XiangqiPersonalRank.Ranked(
          doc.flatMap(_.getAsOpt[Int]("n")).getOrElse(0) + 1,
          LightRank(
            user.light,
            track,
            perf.score,
            RankPolicy(track).catalog.code(perf.score),
            perf.progress
          )
        )
