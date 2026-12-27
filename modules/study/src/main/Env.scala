package lila.study

import com.softwaremill.macwire.*
import play.api.Configuration
import play.api.libs.ws.StandaloneWSClient

import lila.core.config.*
import lila.core.socket.{ GetVersion, SocketVersion }

@Module
final class Env(
    appConfig: Configuration,
    ws: StandaloneWSClient,
    lightUserApi: lila.core.user.LightUserApi,
    gamePgnDump: lila.core.game.PgnDump,
    divider: lila.core.game.Divider,
    gameRepo: lila.core.game.GameRepo,
    namer: lila.core.game.Namer,
    userApi: lila.core.user.UserApi,
    flairApi: lila.core.user.FlairApi,
    explorer: lila.core.game.Explorer,
    notifyApi: lila.core.notify.NotifyApi,
    federations: lila.core.playerDirectory.Federation.FedsOf,
    prefApi: lila.core.pref.PrefApi,
    relationApi: lila.core.relation.RelationApi,
    socketKit: lila.core.socket.SocketKit,
    socketReq: lila.core.socket.SocketRequester,
    chatApi: lila.core.chat.ChatApi,
    analyser: lila.tree.Analyser,
    analysisJson: lila.tree.AnalysisJson,
    annotator: lila.tree.Annotator,
    mongo: lila.db.Env,
    net: lila.core.config.NetConfig,
    cacheApi: lila.memo.CacheApi,
    settingStore: lila.memo.SettingStore.Builder
)(using
    Executor,
    Scheduler,
    org.apache.pekko.stream.Materializer,
    lila.core.config.RateLimit,
    lila.core.playerDirectory.Federation.Guess,
    lila.core.playerDirectory.GetPlayer,
    lila.core.playerDirectory.Federation.GetName,
    lila.core.i18n.Translator
):

  private lazy val studyDb = mongo.asyncDb("study", appConfig.get[String]("study.mongodb.uri"))

  def version(studyId: StudyId): Fu[SocketVersion] =
    socket.rooms.ask[SocketVersion](studyId.into(RoomId))(GetVersion.apply)

  def isConnected(studyId: StudyId, userId: UserId): Fu[Boolean] =
    socket.isPresent(studyId, userId)

  private lazy val socket: StudySocket = wire[StudySocket]

  val studyRepo = StudyRepo(studyDb(CollName("study")), studyDb(CollName("study_chapter_flat")))
  val chapterRepo = ChapterRepo(studyDb(CollName("study_chapter_flat")), studyRepo)
  private val topicRepo = StudyTopicRepo(studyDb(CollName("study_topic")))
  private val userTopicRepo = StudyUserTopicRepo(studyDb(CollName("study_user_topic")))

  lazy val jsonView = wire[JsonView]

  private lazy val chapterMaker = wire[ChapterMaker]

  private lazy val explorerGame = ExplorerGameApi(
    explorer,
    pov => namer.playerTextBlocking(pov)(using lightUserApi.sync),
    net.baseUrl,
    appConfig.get[String]("explorer.internal_endpoint"),
    ExplorerGameApi.post(ws)
  )

  private lazy val studyMaker = wire[StudyMaker]

  private lazy val studyInvite = wire[StudyInvite]

  lazy val chapterAnalysis = ChapterAnalysis(gameRepo.gameFromSecondary, analyser.byId)

  private lazy val serverEvalRequester = wire[ServerEval.Requester]

  private lazy val sequencer = wire[StudySequencer]

  lazy val serverEvalMerger = wire[ServerEval.Merger]

  lazy val topicApi = wire[StudyTopicApi]

  lazy val api: StudyApi = wire[StudyApi]

  lazy val pager = wire[StudyPager]

  lazy val preview = wire[ChapterPreviewApi]

  lazy val pgnDump = wire[PgnDump]

  lazy val gifExport = GifExport(ws, appConfig.get[String]("game.gifUrl"))

  def findConnectedUsersIn(studyId: StudyId)(filter: Iterable[UserId] => Fu[List[UserId]]): Fu[List[UserId]] =
    studyRepo
      .membersById(studyId)
      .flatMap:
        _.map(_.members.keys)
          .filter(_.nonEmpty)
          .so: members =>
            filter(members).flatMap:
              _.parallel: streamer =>
                isConnected(studyId, streamer).dmap(_.option(streamer))
              .dmap(_.flatten)

  lila.common.Cli.handle:
    case "study" :: "rank" :: "reset" :: Nil =>
      studyRepo.resetAllRanks.map: count =>
        s"$count done"
    case "study" :: "schema" :: "install" :: Nil =>
      chapterRepo.ensureSchemaValidator().inject("study_chapter_flat schema validator installed")
    case "study" :: "variants" :: "reindex" :: Nil =>
      studyRepo
        .ensureVariantsIndexed(recomputeAll = true)
        .map: count =>
          s"$count studies indexed"

  chapterRepo
    .ensureSchemaValidator()
    .recover: e =>
      logger.warn("Study chapter schema validator update failed", e)
    .flatMap(_ => studyRepo.ensureVariantsIndexed())
    .recover: e =>
      logger.warn("Study variant backfill failed", e)

  lila.common.Bus.sub[lila.tree.StudyAnalysisProgress]:
    case lila.tree.StudyAnalysisProgress(analysis, complete) => serverEvalMerger(analysis, complete)

  lila.common.Bus.sub[lila.core.user.UserDelete]: del =>
    for
      _ <- api.deletePrivateByOwner(del.id)
      _ <- studyRepo.anonymizeAllOf(del.id)
      _ <- topicApi.userTopicsDelete(del.id)
    yield ()
