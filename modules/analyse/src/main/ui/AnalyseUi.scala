package lila.analyse
package ui

import chess.format.{ Fen, Uci }
import play.api.libs.json.*

import lila.common.Json.given
import lila.ui.*
import lila.ui.ScalatagsTemplate.*

final class AnalyseUi(helpers: Helpers)(endpoints: AnalyseEndpoints):
  import helpers.*

  def miniSpan(fen: Fen.Board, color: Color = chess.White, lastMove: Option[Uci] = None) =
    chessgroundMini(fen, color, lastMove)(span)

  def explorerAndCevalConfig(using ctx: Context) =
    Json.obj(
      "explorer" -> Json.obj(
        "endpoint" -> endpoints.explorer,
        "tablebaseEndpoint" -> endpoints.tablebase,
        "showRatings" -> ctx.pref.showRatings
      ),
      "externalEngineEndpoint" -> endpoints.externalEngine
    )

  def titleOf(pov: Pov)(using Translate) =
    s"${playerText(pov.game.pov(chess.White))} vs ${playerText(pov.game.pov(chess.Black))}: ${trans.site.analysis.txt()}"

  def userAnalysis(
      data: JsObject,
      tagTypes: JsValue,
      graph: OpenGraph
  )(using ctx: Context, t: Translate) =
    bits
      .page(trans.site.xiangqiAnalysisTitle.txt(), noRobots = false)
      .css("analyse.free")
      .css(ctx.pref.hasKeyboardMove.option("keyboardMove"))
      .css(ctx.blind.option("round.nvui"))
      .i18n(_.notation, _.study)
      .i18nOpt(ctx.speechSynthesis, _.nvui)
      .i18nOpt(ctx.blind, _.keyboardMove, _.nvui)
      .js(List(analyseNvuiTag))
      .js(
        bits.analyseModule(
          "userAnalysis",
          Json.obj(
            "data" -> data,
            "tagTypes" -> tagTypes,
            "userId" -> ctx.userId
          ) ++ explorerAndCevalConfig
        )
      )
      .graph(graph):
        main(cls := "analyse")(
          div(cls := "analyse__tools box box-pad")(
            h1(graph.title),
            p(graph.description)
          )
        )

  def gameReplay(
      titleText: String,
      data: JsObject,
      tagTypes: JsValue,
      analysisInProgress: Boolean,
      analysisRequestUrl: Option[String],
      graph: OpenGraph,
      publicScore: Option[Frag],
      gameSide: Frag,
      crosstable: Option[Frag],
      chatJson: Option[JsObject]
  )(using ctx: Context, t: Translate) =
    val title = if publicScore.isDefined then graph.title else s"$titleText: ${trans.site.analysis.txt()}"
    bits
      .page(title, noRobots = publicScore.isEmpty)
      .css("analyse.round")
      .css(ctx.pref.hasKeyboardMove.option("keyboardMove"))
      .css(ctx.blind.option("round.nvui"))
      .i18n(_.notation, _.study)
      .i18nOpt(ctx.speechSynthesis, _.nvui)
      .i18nOpt(ctx.blind, _.keyboardMove, _.nvui)
      .js(List(analyseNvuiTag))
      .js(
        bits.analyseModule(
          "replay",
          Json
            .obj(
              "data" -> data,
              "tagTypes" -> tagTypes,
              "userId" -> ctx.userId,
              "chat" -> chatJson,
              "analysisInProgress" -> analysisInProgress
            )
            .add("analysisRequestUrl" -> analysisRequestUrl)
            .add("hunter" -> Granter.opt(_.ViewBlurs)(using ctx.me)) ++
            explorerAndCevalConfig
        )
      )
      .graph(graph):
        main(cls := "analyse")(
          st.aside(cls := "analyse__side")(
            gameSide,
            crosstable.map(div(cls := "ctable")(_))
          ),
          publicScore.map(div(cls := "analyse__tools box box-pad")(_))
        )

  object bits:

    val dataPanel = attr("data-panel")

    def page(title: String, noRobots: Boolean = true): Page =
      Page(title)
        .flag(_.zoom)
        .flag(_.noRobots, noRobots)
        .flag(_.crossSiteIsolation)
        .csp:
          cspExternalEngine.compose(_.withPeer.withExternalAnalysisApis.withInlineIconFont.withChessDbCn)

    def cspExternalEngine: Update[ContentSecurityPolicy] =
      _.withWebAssembly.withExternalEngine(endpoints.externalEngine)

    def analyseModule(mode: "userAnalysis" | "replay", json: JsObject) =
      PageModule("analyse.user", Json.obj("mode" -> mode, "cfg" -> json))

    val embedUserAnalysisBody = div(id := "main-wrap", cls := "is2d")(
      main(cls := "analyse")(
        div(cls := "analyse__board main-board")(chessgroundBoard),
        div(cls := "analyse__tools"),
        div(cls := "analyse__controls")
      )
    )
