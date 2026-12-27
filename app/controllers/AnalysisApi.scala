package controllers
package analysisApi

import play.api.libs.json.{ Json, JsObject, JsValue, Reads, Writes }
import play.api.libs.streams.Accumulator
import play.api.mvc.{ EssentialAction, Result }

import lila.app.*
import lila.xiangqi.{ Xiangqi, XiangqiRules, XiangqiNotation }
import lila.xiangqi.XiangqiJson.given

final class AnalysisApi(env: Env) extends LilaController(env) with lila.web.TheftPrevention:

  def kingdomNotebookGet(gameId: GameId) = AuthOrScoped(_.Web.Mobile) { _ ?=> me ?=>
    Found(env.threeKingdoms.repo.byId(gameId)): game =>
      if !game.userIds.contains(me.userId) then notFound
      else
        for
          saved <- env.analyse.gameNotebook.get(gameId, me.userId)
          snapshot <- env.threeKingdoms.conditionalMoves.snapshot(game, me.userId)
        yield
          import lila.threeKingdoms.ConditionalMoves.given
          Ok(
            saved ++ Json.obj(
              "game" -> env.threeKingdoms.json(game, history = true),
              "forecast" -> snapshot._2,
              "forecastVersion" -> snapshot._1,
              "canForecast" -> env.threeKingdoms.conditionalMoves.available(game)
            )
          ).noCache
  }

  def kingdomForecastPut(gameId: GameId) =
    AuthOrScopedBodyWithParser(parse.json(lila.threeKingdoms.ConditionalMoves.maxBytes))(_.Web.Mobile) {
      ctx ?=> me ?=>
        import lila.threeKingdoms.ConditionalMoves.{ given, * }
        val body = ctx.body.body
        (
          (body \ "revision").asOpt[Int],
          (body \ "lines").asOpt[Lines](using linesReads),
          (body \ "forecastVersion").asOpt[Long]
        ) match
          case (Some(revision), Some(lines), Some(version)) =>
            env.threeKingdoms.api
              .saveConditional(gameId, me.userId, revision, lines, version)
              .map(next => Ok(Json.obj("lines" -> lines, "forecastVersion" -> next)).noCache)
              .recover:
                case StalePlan => Conflict(jsonError("staleRevision"))
                case InvalidLine => BadRequest(jsonError("Invalid conditional line"))
          case _ => fuccess(BadRequest(jsonError("Invalid conditional line")))
    }

  def kingdomNotebookPut(gameId: GameId) = AuthOrScopedBodyWithParser(parse.json(1024 * 1024))(_.Web.Mobile) {
    ctx ?=> me ?=>
      Found(env.threeKingdoms.repo.byId(gameId)): game =>
        if !game.userIds.contains(me.userId) then notFound
        else
          saveNotebook(
            gameId,
            me.userId,
            ctx.body.body,
            lila.analyse.GameNotebook.validKingdom(
              _,
              lila.threeKingdoms.PositionCodec.write(game.initial),
              game.initial.turn.color,
              action => lila.threeKingdoms.Move.parse(action).isDefined
            )
          )
  }

  private def saveNotebook(
      gameId: GameId,
      userId: UserId,
      body: JsValue,
      valid: JsObject => Boolean
  ): Fu[Result] =
    ((body \ "revision").asOpt[Int], (body \ "data").asOpt[JsObject]) match
      case (Some(revision), Some(data)) if revision >= 0 && valid(data) =>
        env.analyse.gameNotebook
          .save(gameId, userId, revision, data)
          .map:
            case true => Ok(Json.obj("revision" -> (revision + 1))).noCache
            case false => Conflict(jsonError("Notes changed in another session. Reload before saving."))
      case _ => fuccess(BadRequest(jsonError("Invalid game notebook")))

  private def notebookAnalysis(pov: Pov)(using ctx: Context) =
    env.round.jsonView.userAnalysisJson(
      pov,
      ctx.pref,
      Some(chess.format.Fen.Full(pov.game.xiangqi.initialFen)),
      if pov.color.white then Xiangqi.Side.Red else Xiangqi.Side.Black,
      owner = true,
      notationStyle = ctx.pref.xiangqiNotationStyle(ctx.lang)
    ) ++ Json.obj("tree" -> lila.tree.XiangqiTreeJson(pov.game, none, lila.tree.ExportOptions()))

  def guestNotebook(gameId: GameId) = Open:
    Found(env.round.proxyRepo.game(gameId).orElse(env.game.gameRepo.game(gameId))): game =>
      ownedPovForReq(game).filterNot(_.player.hasUser) match
        case None => notFound
        case Some(pov) =>
          Ok(
            Json.obj(
              "analysis" -> notebookAnalysis(pov),
              "canForecast" -> game.forecastable,
              "onMyTurn" -> (game.turnColor == pov.color)
            )
          ).noCache.toFuccess

  def notebookGet(gameId: GameId) = AuthOrScoped(_.Web.Mobile) { ctx ?=> me ?=>
    Found(env.round.proxyRepo.game(gameId).orElse(env.game.gameRepo.game(gameId))): game =>
      game.players.find(_.isUser(me.userId)) match
        case None => notFound
        case Some(player) =>
          val pov = Pov(game, player)
          val data = notebookAnalysis(pov)
          import lila.round.Forecast.given
          for
            saved <- env.analyse.gameNotebook.get(gameId, me.userId)
            forecast <- env.round.forecastApi.snapshot(pov)
          yield Ok(
            saved ++ Json.obj(
              "analysis" -> data,
              "forecast" -> forecast.filter(_.steps.nonEmpty),
              "forecastVersion" -> forecast.fold(0L)(_.version),
              "canForecast" -> game.forecastable,
              "onMyTurn" -> (game.turnColor == player.color)
            )
          ).noCache
  }

  def notebookPut(gameId: GameId) = AuthOrScopedBodyWithParser(parse.json(1024 * 1024))(_.Web.Mobile) {
    ctx ?=> me ?=>
      Found(env.round.proxyRepo.game(gameId).orElse(env.game.gameRepo.game(gameId))): game =>
        if !game.players.exists(_.isUser(me.userId)) then notFound
        else
          saveNotebook(
            gameId,
            me.userId,
            ctx.body.body,
            lila.analyse.GameNotebook.validTree(_, game.xiangqi.initialFen)
          )
  }

  private val traffic = lila.web.AnalysisLimit(using env.executor, env.net.rateLimit)

  private def metered(action: EssentialAction): EssentialAction = EssentialAction: request =>
    if traffic.admit(request.ipAddress) then action(request)
    else Accumulator.done(rateLimitedJson)

  private def analysisBody(maxBytes: Int = 32 * 1024)(
      run: BodyContext[JsValue] ?=> JsValue => Fu[Result]
  ): EssentialAction = metered(AnonBodyOf(parse.json(maxBytes))(run))

  def catalogAnalysis(id: String) = metered:
    Open:
      if !lila.analyse.GameAnalysisImport.validCatalogId(id) then BadRequest(jsonError("Invalid catalog ID"))
      else
        env.analyse.repo
          .byId(lila.tree.Analysis.Id.Catalog(id))
          .map: analysis =>
            Ok(Json.obj("analysis" -> analysis.map(lila.analyse.XiangqiAnalysis.json))).noCache

  def position(strict: Boolean) = analysisBody(): body =>
    nativeJson[Xiangqi.Position, Xiangqi.State](body): raw =>
      val input = raw.copy(initialFen = Xiangqi.Fen.fromExternal(raw.initialFen))
      if strict then
        XiangqiRules.validateStandardPosition(input.initialFen).flatMap(_ => XiangqiRules.position(input))
      else XiangqiRules.position(input)

  def move = analysisBody(): body =>
    nativeJson[Xiangqi.MoveCommand, Xiangqi.MoveResult](body): command =>
      XiangqiRules
        .game(
          Xiangqi.Position(
            command.initialFen,
            command.moves,
            command.ruleset,
            command.reveals,
            command.knownCaptures
          )
        )
        .flatMap: game =>
          if game.isBanqi then lila.xiangqi.Banqi.advance(game, command.move, command.reveal)
          else if game.isJieqi then
            lila.xiangqi.Jieqi.analysisMove(game, command.move, command.reveal, command.captureReveal)
          else XiangqiRules.move(game, command.move)

  def variation = analysisBody(): body =>
    nativeJson[Xiangqi.VariationCommand, Xiangqi.VariationResult](body)(XiangqiRules.variation)

  def moveLabels = analysisBody(4096): body =>
    nativeJson[Xiangqi.MoveLabelsCommand, Map[String, Xiangqi.MoveLabels]](body)(XiangqiRules.moveLabels)

  def notationMove = analysisBody(): body =>
    nativeJson[Xiangqi.NotationMoveCommand, Xiangqi.MoveResult](body): input =>
      for
        _ <- Either.cond(input.notation.length <= 32, (), "Move notation is too long")
        game <- lila.xiangqi.XiangqiEvaluation.game(
          Xiangqi.Position(input.initialFen, input.moves, input.ruleset)
        )
        move <- XiangqiRules.resolveNotation(game, input.notation)
        result <- XiangqiRules.move(game, move)
      yield result

  private val motifsCache = env.memo.cacheApi
    .notLoadingSync[Xiangqi.Position, Either[String, lila.xiangqi.XiangqiMotifs.Motifs]](
      256,
      "xiangqi.motifs"
    ):
      _.maximumSize(256).expireAfterWrite(5.minutes).build()

  def motifs = analysisBody(): body =>
    validated[Xiangqi.Position](body): position =>
      val cached = motifsCache.getIfPresent(position)
      traffic.motifs(ctx.ip, cached.isDefined, fuccess(rateLimitedJson)):
        response(cached.getOrElse(motifsCache.get(position, lila.xiangqi.XiangqiMotifs.apply))).toFuccess

  def book = analysisBody(100_000): body =>
    traffic.book(ctx.ip, fuccess(rateLimitedJson)):
      validated[lila.analyse.XiangqiBook.Request](body): request =>
        env.analyse.xiangqiBook(request).map(response(_))

  // Repeated short wiki examples share parsed positions. Long user imports remain uncached.
  private val notationCache = env.memo.cacheApi
    .notLoadingSync[Xiangqi.NotationImport, Either[String, Xiangqi.ImportedMoveTree]](64, "xiangqi.notation"):
      _.maximumSize(64).expireAfterWrite(10.minutes).build()

  def importNotation(strict: Boolean) = analysisBody(512 * 1024): body =>
    validated[Xiangqi.NotationImport](body): command =>
      val cacheable = command.notation.length <= 4000
      val cached = if cacheable then notationCache.getIfPresent(command) else None
      traffic.notation(ctx.ip, cached.isDefined, fuccess(rateLimitedJson)):
        val tree = cached.getOrElse:
          if cacheable then notationCache.get(command, XiangqiNotation.importTree)
          else XiangqiNotation.importTree(command)
        val result =
          if strict then tree.flatMap(t => XiangqiRules.validateStandardPosition(t.initialFen).map(_ => t))
          else tree
        response(result).toFuccess

  private def validated[A: Reads](body: JsValue)(run: A => Fu[Result]): Fu[Result] =
    body
      .validate[A]
      .fold(
        errors => fuccess(BadRequest(jsonError(lila.common.Json.firstErrorSummary(errors)))),
        run
      )

  private def response[B: Writes](result: Either[String, B]): Result =
    result.fold(error => BadRequest(jsonError(error)), value => JsonOk(Json.toJson(value)))

  private def nativeJson[A: Reads, B: Writes](body: JsValue)(run: A => Either[String, B]): Fu[Result] =
    validated[A](body)(a => fuccess(response(run(a))))
