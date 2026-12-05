package controllers

import chess.ByColor
import play.api.libs.json.{ Json, JsObject }
import play.api.mvc.*

import lila.app.{ *, given }
import lila.common.Json.given
import lila.core.id.GameFullId
import lila.xiangqi.{ Xiangqi, XiangqiRules }
import lila.xiangqi.XiangqiJson.given

final class UserAnalysis(
    env: Env,
    roundC: => Round
) extends LilaController(env)
    with lila.web.TheftPrevention:

  def index = load(none)
  def indexLang = LangPage(routes.UserAnalysis.index)(serve(none))

  def parseArg(arg: String) =
    arg.split("/", 2) match
      case Array("xiangqi") => load(none)
      case Array("xiangqi", fen) => load(fen.some)
      case Array("minixiangqi") => load(Some(lila.xiangqi.MiniXiangqiRules.startFen))
      case Array("minixiangqi", fen) => load(fen.some)
      case Array("janggi") => load(Some(lila.xiangqi.JanggiRules.startFen))
      case Array("janggi", fen) => load(Some(lila.xiangqi.JanggiRules.nativeFen(fen.replace('_', ' '))))
      case Array("jungle") => load(Some(lila.xiangqi.JungleRules.startFen))
      case Array("jungle", fen) => load(fen.some)
      case Array("manchu") => load(Some(lila.xiangqi.ManchuRules.startFen))
      case Array("manchu", fen) => load(fen.some)
      case Array("banqi") => load(Some(lila.xiangqi.Banqi.startFen))
      case Array("banqi", fen) => load(fen.some)
      case Array("jieqi") => load(Some(lila.xiangqi.Jieqi.startFen))
      case Array("jieqi", fen) => load(fen.some)
      case Array("threeKingdoms") | Array("threeKingdoms", _) =>
        Open:
          Ok.page(views.xiangqi.threeKingdomsAnalysis())
            .dmap(_.enforceCrossSiteIsolation)
      case _ => load(arg.some)

  def embed = Anon:
    given EmbedContext = EmbedContext(summon[Context], defaultUiTheme = lila.pref.UiThemes.light.key)
    if !Xiangqi.Fen
        .board(get("fen").getOrElse(Xiangqi.startFen))
        .exists(b => lila.xiangqi.VariantPolicy.communityContent(b.variant))
    then notFound
    else Ok.snip(views.boardViewer(Json.obj("initialFen" -> get("fen"), "orientation" -> get("color"))))

  private def parseOrientation(raw: Option[String]): Option[Xiangqi.Side] =
    raw
      .map(_.trim.toLowerCase)
      .collect:
        case "red" | "white" | "r" | "w" => Xiangqi.Side.Red
        case "black" | "b" => Xiangqi.Side.Black

  private def load(pathFen: Option[String]) = Open(serve(pathFen))

  private def serve(pathFen: Option[String])(using Context) =
    if get("variant").contains("threeKingdoms") then
      Ok.page(views.xiangqi.threeKingdomsAnalysis()).dmap(_.enforceCrossSiteIsolation)
    else
      val rawFen = pathFen.map(_.replace('_', ' ')).orElse(get("fen").map(_.trim).filter(_.nonEmpty))
      val fen = rawFen.map: f =>
        if get("variant").contains("janggi") then lila.xiangqi.JanggiRules.nativeFen(f) else f
      val orientation = parseOrientation(get("color")).getOrElse(Xiangqi.Side.Red)
      XiangqiRules.game(Xiangqi.Position(initialFen = fen.getOrElse(Xiangqi.startFen))) match
        case Left(error) => fuccess(BadRequest(jsonError(error)))
        case Right(game) =>
          val pov = makePov(game)
          val root = lila.tree.Root(game.state, game.ruleset)
          val variant = pov.game.nativeVariant
          for
            baseData <- env.analyse.externalEngine.withExternalEngines(
              env.round.jsonView.userAnalysisJson(
                pov,
                ctx.pref,
                fen.map(chess.format.Fen.Full.apply),
                orientation,
                owner = false,
                notationStyle = ctx.pref.xiangqiNotationStyle(ctx.lang)
              )
            )
            nativeGame = (baseData \ "game").as[JsObject] +
              ("variant" -> Json.obj("key" -> variant.key, "name" -> variant.name, "short" -> variant.name))
            data = (baseData + ("game" -> nativeGame))
              .add("tree" -> lila.tree.Node.writeJson(root).some)
            page <- renderPage(views.analyse.userAnalysis(data))
          yield Ok(page).enforceCrossSiteIsolation

  def game(gameId: GameId, color: Color) = Open:
    Found(env.round.proxyRepo.pov(gameId, color).orElse(env.game.gameRepo.pov(gameId, color))): pov =>
      roundC.explicitReplay(pov)

  def gameAlias(gameId: GameId, color: Color) = game(gameId, color)

  private[controllers] def makePov(game: Xiangqi.Game): Pov =
    Pov(
      lila.core.game
        .newGame(
          xiangqi = game,
          players = ByColor(lila.game.Player.make(_, none)),
          rated = chess.Rated.No,
          source = lila.core.game.Source.Api,
          pgnImport = None
        )
        .withId(lila.game.Game.syntheticId),
      if game.state.turn.red then Color.White else Color.Black
    )

  private def forecastReload = JsonOk(Json.obj("reload" -> true))

  def forecastsPost(fullId: GameFullId) = AuthOrScopedBodyWithParser(parse.json)(_.Web.Mobile) { ctx ?=> _ ?=>
    import lila.round.Forecast
    Found(env.round.proxyRepo.pov(fullId)): pov =>
      if isTheft(pov) then theftResponse
      else
        ctx.body.body
          .validate[Forecast.Steps]
          .fold(
            err => BadRequest(err.toString),
            forecasts =>
              val fu = for
                _ <- env.round.forecastApi.save(pov, forecasts)
                res <- env.round.forecastApi.loadForDisplay(pov)
              yield res.fold(JsonOk(Json.obj("none" -> true)))(JsonOk(_))
              fu.recover:
                case Forecast.OutOfSync => forecastReload
                case _: lila.core.round.ClientError => forecastReload
          )
  }

  def forecastsGet(fullId: GameFullId) = Scoped(_.Web.Mobile) { _ ?=> _ ?=>
    Found(env.round.proxyRepo.pov(fullId)): pov =>
      JsonOk(env.round.mobile.forecast(pov.game, pov.fullId.anyId))
  }

  def forecastsOnMyTurn(fullId: GameFullId, uci: String) =
    AuthOrScopedBodyWithParser(parse.json)(_.Web.Mobile) { ctx ?=> _ ?=>
      import lila.round.Forecast
      Found(env.round.proxyRepo.pov(fullId)): pov =>
        if isTheft(pov) then theftResponse
        else
          ctx.body.body
            .validate[Forecast.Steps]
            .fold(
              err => BadRequest(err.toString),
              forecasts =>
                for
                  _ <- env.round.forecastApi
                    .playAndSave(pov, uci, forecasts)
                    .recover:
                      case _: Exception => ()
                  wait = (1 + Forecast.maxPlies(forecasts).min(10)) * 50
                  _ <- lila.common.LilaFuture.sleep(wait.millis)
                yield forecastReload
            )
    }

object UserAnalysis:

  def bootstrap(
      pov: Pov,
      analysis: Option[lila.tree.Analysis] = none,
      analysisInProgress: Boolean = false
  )(using lila.core.LightUser.Getter, Executor): Fu[JsObject] =
    pov.game.players
      .traverse(player =>
        player.userId
          .so(summon[lila.core.LightUser.Getter])
          .map(lila.game.Namer.recordedPlayerText(player, _, pov.game.nativeVariant))
      )
      .map: names =>
        bootstrapData(pov, names, analysis, analysisInProgress)

  private[controllers] def bootstrapData(
      pov: Pov,
      names: ByColor[String],
      analysis: Option[lila.tree.Analysis],
      analysisInProgress: Boolean
  ): JsObject =
    import lila.xiangqi.XiangqiJson.given
    Json
      .obj(
        "gameId" -> pov.gameId,
        "engineAllowed" -> (!pov.game.isCorrespondence || pov.game.finished),
        "title" -> s"${names.white} – ${names.black}",
        "headers" -> Json
          .obj(
            (if pov.game.isBanqi then "first" else "red") -> names.white,
            (if pov.game.isBanqi then "second" else "black") -> names.black,
            "result" -> lila.game.PgnDump.result(pov.game),
            "gameid" -> pov.gameId
          )
          .add("firstarmy" -> Option.when(pov.game.isBanqi)(pov.game.position.fen.split(" ")(3)).collect {
            case "r" => "Red"
            case "b" => "Black"
          }),
        "initialFen" -> pov.game.xiangqi.initialFen,
        "moves" -> pov.game.xiangqi.moves,
        "notations" -> pov.game.xiangqi.wxf,
        "chineseNotations" -> pov.game.xiangqi.chineseWxf,
        "states" -> pov.game.visibleStates,
        "variant" -> pov.game.nativeVariant.key,
        "ruleset" -> pov.game.xiangqi.ruleset,
        "orientation" -> (if pov.color.white then Xiangqi.Side.Red else Xiangqi.Side.Black),
        "analysisInProgress" -> analysisInProgress,
        "analysisRequestUrl" ->
          (analysis.isEmpty && lila.game.GameExt.analysable(pov.game))
            .option(routes.Analyse.requestAnalysis(pov.gameId).url),
        "analysis" -> analysis.map(lila.analyse.XiangqiAnalysis.json)
      )
      .add(
        "recordedClock" ->
          (if pov.game.finished then lila.game.RecordedClockTimeline(pov.game) else None).map(_.json)
      )
