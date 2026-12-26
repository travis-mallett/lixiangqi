package lila.user

import com.softwaremill.macwire.*
import com.softwaremill.tagging.*

import lila.core.config.*
import lila.core.userId
import lila.common.Bus

@Module
final class Env(
    db: lila.db.Db,
    getFile: lila.common.config.GetRelativeFile,
    yoloDb: lila.db.AsyncDb @@ lila.db.YoloDb,
    cacheApi: lila.memo.CacheApi,
    isOnline: lila.core.socket.IsOnline,
    onlineIds: lila.core.socket.OnlineIds
)(using Executor)(using scheduler: Scheduler):

  val perfsRepo = UserPerfsRepo(db(CollName("user_perf")))
  val repo = UserRepo(db(CollName("user4")))

  val api = wire[UserApi]

  val variantStats = VariantStatsApi(db, repo)
  scheduler.scheduleWithFixedDelay(15.seconds, 1.minute): () =>
    variantStats
      .recoverInvalidations()
      .failed
      .foreach(e => lila.log("variantStats").error("Replay recovery", e))

  Bus.sub[lila.core.user.UserDelete]: deleted =>
    lightUserApi.invalidate(deleted.id)
    variantStats
      .invalidate(deleted.id, deleted = true)
      .failed
      .foreach(e => lila.log("variantStats").error("Account deletion", e))

  val lightUserApi: LightUserApi = wire[LightUserApi]

  export lightUserApi.{
    async as lightUser,
    asyncFallback as lightUserFallback,
    sync as lightUserSync,
    syncFallback as lightUserSyncFallback,
    isBotSync
  }

  lazy val jsonView = wire[JsonView]

  lazy val noteApi = NoteApi(db(CollName("note")))

  lazy val trophyApi = TrophyApi(db(CollName("trophy")), db(CollName("trophyKind")), cacheApi)

  private lazy val rankingColl = yoloDb(CollName("ranking")).failingSilently()

  lazy val rankingApi = wire[RankingApi]
  lazy val xiangqiRankingApi = wire[XiangqiRankingApi]

  lazy val cached: Cached = wire[Cached]

  lazy val forms = wire[UserForm]

  val flairApi = wire[FlairApi]

  val flagApi: lila.core.user.FlagApi = Flags

  Bus.sub[lila.core.mod.MarkCheater]:
    case lila.core.mod.MarkCheater(userId, true) =>
      variantStats
        .invalidate(userId)
        .failed
        .foreach(e => lila.log("variantStats").error("Fair-play replay", e))
      rankingApi.remove(userId)
      repo.setRoles(userId, Nil)

  Bus.sub[lila.core.mod.MarkBooster]: m =>
    if m.value then
      variantStats
        .invalidate(m.userId)
        .failed
        .foreach(e => lila.log("variantStats").error("Fair-play replay", e))
      rankingApi.remove(m.userId)
      repo.setRoles(m.userId, Nil)

  Bus.sub[lila.core.mod.RankBan]: k =>
    if k.value then
      variantStats
        .invalidate(k.userId)
        .failed
        .foreach(e => lila.log("variantStats").error("Rank-ban replay", e))
      rankingApi.remove(k.userId)

  Bus.sub[lila.core.misc.puzzle.StreakRun]: r =>
    api.addPuzRun("streak", r.userId, r.score)

  scheduler.scheduleAtFixedRate(1.hour, 1.hour): () =>
    repo.unsetFlairs(FlairApi.badFlairs.flush())
