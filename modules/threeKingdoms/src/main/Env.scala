package lila.threeKingdoms

import com.softwaremill.macwire.*
import lila.core.config.CollName

@Module
final class Env(
    db: lila.db.Db,
    cacheApi: lila.memo.CacheApi,
    users: lila.user.UserApi,
    userRepo: lila.user.UserRepo,
    variantStats: lila.user.VariantStatsApi,
    lightUser: lila.core.LightUser.GetterSyncFallback,
    relations: lila.core.relation.RelationApi,
    granter: lila.challenge.ChallengeGranter,
    notifyApi: lila.notify.NotifyApi
)(using Executor, Scheduler):
  val repo = GameRepo(db(CollName("three_kingdoms_game")))
  val cached = wire[Cached]
  val json = wire[JsonView]
  val streams = wire[GameStreams]
  private val challengeColl = db(CollName("three_kingdoms_challenge"))
  val maker = GameMaker(repo, challengeColl)
  private val accounting = wire[GameAccounting]
  val conditionalMoves = ConditionalMoves(db(CollName("three_kingdoms_forecast")))
  val api = wire[GameApi]
  val challenges = ChallengeApi(challengeColl, maker, ChallengePlayers(users, granter, relations, notifyApi))
  private var sweeping = false
  summon[Scheduler].scheduleWithFixedDelay(3.seconds, 1.second): () =>
    synchronized:
      if !sweeping then
        sweeping = true
        api
          .tick()
          .flatMap(_ => api.finishUnattendedDuels())
          .onComplete: result =>
            result.failed.foreach(e => logger.error("Clock sweep failed", e))
            synchronized { sweeping = false }
  summon[Scheduler].scheduleWithFixedDelay(10.seconds, 1.minute): () =>
    api.recoverSettlements().failed.foreach(e => logger.error("Settlement recovery failed", e))
    challenges.recover().failed.foreach(e => logger.error("Challenge recovery failed", e))
