package lila.puzzle

import com.softwaremill.macwire.*
import play.api.Configuration

import lila.common.autoconfig.{ *, given }
import lila.core.config.*
import lila.db.AsyncColl
import lila.core.i18n.Translate

@Module
private class PuzzleConfig(
    @ConfigName("mongodb.uri") val mongoUri: String,
    @ConfigName("collection.puzzle") val puzzleColl: CollName,
    @ConfigName("collection.round") val roundColl: CollName,
    @ConfigName("collection.path") val pathColl: CollName,
    @ConfigName("collection.userStats") val userStatsColl: CollName
)

@Module
final class Env(
    appConfig: Configuration,
    historyApi: lila.core.history.HistoryApi,
    lightUserApi: lila.core.user.LightUserApi,
    userApi: lila.core.user.UserApi,
    cacheApi: lila.memo.CacheApi,
    myEngines: lila.core.misc.analysis.MyEnginesAsJson,
    mongo: lila.db.Env
)(using
    Executor,
    org.apache.pekko.actor.ActorSystem,
    org.apache.pekko.stream.Materializer,
    lila.core.i18n.Translator,
    lila.core.config.RateLimit
)(using
    scheduler: Scheduler,
    mode: play.api.Mode
):

  private val config = appConfig.get[PuzzleConfig]("puzzle")(using AutoConfig.loader)

  private val db = mongo.asyncDb("puzzle", config.mongoUri)

  private val publicationJournal = db(CollName("puzzle2_publication"))

  val colls = PuzzleColls(
    puzzle = db(config.puzzleColl),
    round = db(config.roundColl),
    path = db(config.pathColl),
    publication = publicationJournal,
    userStats = db(config.userStatsColl)
  )

  val publication = new PuzzlePublication(colls, publicationJournal)
  scheduler.scheduleAtFixedRate(5.seconds, 5.seconds): () =>
    publication.tick()
  scheduler.scheduleAtFixedRate(10.seconds, 1.hour): () =>
    publication.refreshPaths()

  private val gameJson: GameJson = wire[GameJson]

  val jsonView = wire[JsonView]

  private val pathApi = wire[PuzzlePathApi]

  private val trustApi = wire[PuzzleTrustApi]

  private val countApi = wire[PuzzleCountApi]

  val api: PuzzleApi = wire[PuzzleApi]

  val kidsRewards =
    new KidsRewards(db(CollName("puzzle2_kids_rewards")), id => api.puzzle.find(id).map(_.isDefined))

  val kidsAvatar = new KidsAvatar(db(CollName("kids_avatar")), kidsRewards)

  val session: PuzzleSessionApi = wire[PuzzleSessionApi]

  val anon: PuzzleAnon = wire[PuzzleAnon]

  val selector: PuzzleSelector = wire[PuzzleSelector]

  val batch: PuzzleBatch = wire[PuzzleBatch]

  val stats: PuzzleStatsApi = wire[PuzzleStatsApi]

  private val scoringUris =
    List(config.mongoUri, appConfig.get[String]("mongodb.uri"), appConfig.get[String]("mongodb.yolo.uri"))
  @volatile private var scoringStoreVerified = scoringUris.distinct.size == 1
  private def checkScoringStore(): Funit =
    if scoringStoreVerified then funit
    else
      PuzzleMobileAttempts
        .checkStores(scoringUris):
          val probe = CollName("puzzle2_mobile_attempt")
          for
            puzzle <- db(probe).get
            history <- mongo.yoloDb(probe).get
          yield List(puzzle.db, mongo.mainDb(probe).db, history.db)
        .map(_ => scoringStoreVerified = true)
  val mobileAttempts =
    new PuzzleMobileAttempts(db(CollName("puzzle2_mobile_attempt")), colls.puzzle, checkScoringStore)

  val finisher = wire[PuzzleFinisher]

  val forms = PuzzleForm

  val daily = wire[DailyPuzzle]

  val activity = wire[PuzzleActivity]

  val dashboard = wire[PuzzleDashboardApi]

  val replay = wire[PuzzleReplayApi]

  val history = wire[PuzzleHistoryApi]

  val streak = wire[PuzzleStreakApi]

  val complete = wire[PuzzleComplete]

  private val tagger = wire[PuzzleTagger]

  def streakJsonAndPuzzle(using Option[Me], Translate) =
    given Perf = lila.rating.Perf.default
    streak.apply.flatMapz { case PuzzleStreak(ids, puzzle) =>
      jsonView.streak(puzzle = puzzle, ids = ids).dmap(some)
    }

  lila.common.Cli.handle:
    case "puzzle" :: "issue" :: id :: issue :: Nil =>
      api.puzzle.setIssue(PuzzleId(id), issue).map(if _ then "done" else "not found")

  scheduler.scheduleAtFixedRate(10.minutes, 1.day): () =>
    tagger.addAllMissing

final class PuzzleColls(
    val puzzle: AsyncColl,
    val round: AsyncColl,
    val path: AsyncColl,
    val publication: AsyncColl,
    val userStats: AsyncColl
)
