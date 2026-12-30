package lila.swiss

import reactivemongo.api.bson.*

import lila.core.chess.Rank
import lila.core.swiss.Ranking
import lila.db.dsl.{ *, given }
import lila.memo.CacheApi.*
import lila.memo.CacheApi

final private class SwissRankingApi(
    mongo: SwissMongo,
    cacheApi: CacheApi
)(using Executor):

  def invalidate(id: SwissId): Unit =
    cache.invalidate(id -> false)
    cache.invalidate(id -> true)

  def apply(swiss: Swiss): Fu[Ranking] =
    cache.get(swiss.id -> swiss.isFinished)

  def update(res: SwissScoring.Result): Unit =
    cache.put(res.swiss.id -> false, fuccess(res.ranking))

  private val cache = cacheApi[(SwissId, Boolean), Ranking](512, "swiss.ranking"):
    _.expireAfterWrite(1.hour)
      .maximumSize(1024)
      .buildAsyncFuture { case (id, _) => computeRanking(id) }

  private def computeRanking(id: SwissId): Fu[Ranking] =
    SwissPlayer
      .fields: f =>
        mongo.player.primitive[UserId]($doc(f.swissId -> id), f.rankingSort, f.userId)
      .map:
        _.mapWithIndex: (user, i) =>
          (user, Rank(i + 1))
        .toMap
