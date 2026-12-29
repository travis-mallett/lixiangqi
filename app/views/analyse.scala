package views.analyse

import chess.format.pgn.PgnStr
import play.api.libs.json.{ JsObject, Json }

import lila.app.UiEnv.{ *, given }
import lila.round.RoundGame.secondsSinceCreation

val ui = lila.analyse.ui.AnalyseUi(helpers)(analyseEndpoints)

def userAnalysis(data: JsObject, position: Boolean)(using ctx: Context) =
  ui.userAnalysis(
    data = data,
    tagTypes = Json.toJson(lila.study.StudyPgnTags.typesToString),
    graph = OpenGraph(
      title = trans.site.xiangqiAnalysisTitle.txt(),
      url = routeUrl(routes.UserAnalysis.index),
      description = trans.site.xiangqiAnalysisDescription.txt()
    )
  ).hrefLangs(lila.ui.LangPath(routes.UserAnalysis.index))
    .flag(_.noRobots, position)

def gameReplay(
    pov: Pov,
    titleText: String,
    data: JsObject,
    analysisInProgress: Boolean,
    analysisRequestUrl: Option[String],
    simul: Option[lila.simul.Simul],
    tour: Option[lila.tournament.TourAndTeamVs],
    cross: Option[lila.game.Crosstable.WithMatchup],
    userTv: Option[User],
    chatOption: Option[lila.chat.UserChat.Mine],
    bookmarked: Boolean
)(using ctx: Context) =
  val chatJson = chatOption.map: c =>
    views.chat.json(
      c.chat,
      c.lines,
      name = trans.site.spectatorRoom.txt(),
      timeout = c.timeout,
      withNoteAge = ctx.isAuth.option(pov.game.secondsSinceCreation),
      public = true,
      resource = lila.core.chat.PublicSource.Watcher(pov.gameId),
      voiceChat = ctx.canVoiceChat
    )

  val side = views.game.side(
    pov,
    Some[chess.format.Fen.Full](chess.format.Fen.Full(pov.game.xiangqi.initialFen)),
    tour,
    simul = simul,
    userTv = userTv,
    bookmarked = bookmarked
  )
  val crosstableTag = cross.map: c =>
    views.game.ui.crosstable(pov.player.userId.fold(c)(c.fromPov), pov.gameId.some)

  val graph = views.round.ui.povOpenGraph(pov)
  ui.gameReplay(
    titleText = titleText,
    data = data,
    tagTypes = Json.toJson(lila.study.StudyPgnTags.typesToString),
    analysisInProgress = analysisInProgress,
    analysisRequestUrl = analysisRequestUrl,
    graph = graph,
    publicScore = views.round.replayScore(pov, tour.map(_.tour), graph),
    gameSide = side,
    crosstable = crosstableTag,
    chatJson = chatJson
  )

object embed:

  def userAnalysis(data: JsObject)(using ctx: EmbedContext) =
    views.base.embed.site(
      title = trans.site.analysis.txt(),
      cssKeys = List("analyse.free.embed"),
      pageModule = ui.bits
        .analyseModule("userAnalysis", Json.obj("data" -> data, "embed" -> true) ++ ui.explorerAndCevalConfig)
        .some,
      csp = _.withExternalAnalysisApis.withWebAssembly,
      i18nModules = List(_.site, _.timeago, _.study, _.preferences)
    )(
      ui.bits.embedUserAnalysisBody,
      views.base.page.ui.inlineJs(ctx.nonce, Nil)
    )

  def lpv(pgn: PgnStr, @annotation.unused getPgn: Boolean, @annotation.unused title: String, args: JsObject)(
      using ctx: EmbedContext
  ) =
    views.boardViewer(args ++ Json.obj("pgn" -> pgn.value))

  def notFound(using EmbedContext) =
    views.base.embed.minimal(
      title = trans.web.analyse404GameNotFound.txt(),
      cssKeys = List("viewer.embed")
    ):
      div(cls := "not-found")(h1(trans.web.analyseGameNotFound.txt()))
