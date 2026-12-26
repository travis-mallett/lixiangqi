package controllers

import play.api.libs.json.{ JsArray, JsError, JsObject, JsValue, Json, Reads }
import org.apache.pekko.util.ByteString
import play.api.mvc.*

import lila.app.{ *, given }
import lila.common.HTTPRequest
import lila.common.Json.given
import lila.oauth.AccessToken
import lila.xiangqi.Xiangqi.Side
import lila.xiangqi.XiangqiJson.given

final class Analyse(
    env: Env,
    gameC: => Game,
    roundC: => Round
) extends LilaController(env):

  def requestAnalysis(id: GameId) = AuthOrScoped(_.Web.Mobile) { ctx ?=> me ?=>
    Found(env.game.gameRepo.game(id)): game =>
      env.fishnet
        .analyser(
          game,
          lila.fishnet.Work.Sender(
            userId = me,
            ip = ctx.ip.some,
            mod = isGranted(_.UserEvaluate) || isGranted(_.Relay),
            system = false
          )
        )
        .map:
          _.error.fold(NoContent)(BadRequest(_))
  }

  private[controllers] def replay(
      pov: Pov,
      userTv: Option[lila.user.User]
  )(using ctx: Context): Fu[Result] =
    if pov.game.playable && ctx.userId.exists(id => pov.game.players.exists(_.isUser(id))) then
      val player = pov.game.players.find(p => ctx.userId.exists(p.isUser)).get
      fuccess(Redirect(s"/${pov.game.fullIdOf(player.color).value}"))
    else replayPage(pov, userTv)

  private def replayPage(pov: Pov, userTv: Option[lila.user.User])(using ctx: Context): Fu[Result] =
    val owner = ctx.userId.exists(pov.player.isUser)
    val initialFen = Some[chess.format.Fen.Full](chess.format.Fen.Full(pov.game.xiangqi.initialFen))
    for
      users <- env.user.api.gamePlayers(pov.game.userIdPair, pov.game.perfKey)
      _ = gameC.preloadUsers(users)
      analysis <- env.analyse.repo.byGame(pov.game)
      (analysisInProgress, tour, simul, cross, chat, bookmarked, reviewBase) <- (
        if pov.game.metadata.analysed then fuccess(false)
        else env.fishnet.api.userAnalysisExists(pov.gameId),
        env.tournament.api.gameView.watcher(pov.game),
        pov.game.simulId.so(env.simul.repo.find),
        ctx.noBlind.so(env.game.crosstableApi.withMatchup(pov.game)),
        roundC.getWatcherChat(pov.game),
        env.bookmark.api.exists(pov.game, ctx.me),
        env.api.roundApi.review(
          ref = pov.ref,
          users = users,
          tv = userTv.map(u => lila.round.OnTv.User(u.id)),
          analysis = analysis,
          initialFen = initialFen,
          withFlags = lila.tree.ExportOptions(
            movetimes = true,
            division = true,
            clocks = true
          ),
          owner = owner
        )
      ).tupled
      tags <- env.game.pgnDump.replayTags(pov.game, ctx.pref.showRatings)
      metadata = tags.value.map(t => t.name.toString -> t.value).toMap
      names = chess.ByColor(
        metadata(if pov.game.isBanqi then "First" else "Red"),
        metadata(if pov.game.isBanqi then "Second" else "Black")
      )
      notes <- ctx.userId
        .filter(id => pov.game.players.exists(_.isUser(id)))
        .traverse:
          env.analyse.gameNotebook.get(pov.gameId, _)
      data = buildReplayAnalyseData(pov, names, metadata, owner, reviewBase)
        .add("notebook" -> notes.flatMap(n => (n \ "data").asOpt[JsObject]))
      analysisRequestUrl = (analysis.isEmpty && lila.game.GameExt.analysable(pov.game)).option(
        routes.Analyse.requestAnalysis(pov.gameId).url
      )
      page <- renderPage(
        views.analyse.gameReplay(
          pov = pov,
          titleText = s"${names.white} – ${names.black}",
          data = data,
          analysisInProgress = analysisInProgress,
          analysisRequestUrl = analysisRequestUrl,
          simul = simul,
          tour = tour.map(_.tourAndTeamVs),
          cross = cross,
          userTv = userTv,
          chatOption = chat,
          bookmarked = bookmarked
        )
      )
    yield Ok.rendered(page).noCache.enforceCrossSiteIsolation

  private def buildReplayAnalyseData(
      pov: Pov,
      names: chess.ByColor[String],
      metadata: Map[String, String],
      owner: Boolean,
      reviewBase: JsObject
  )(using ctx: Context): JsObject =
    val variant = pov.game.nativeVariant
    val orientation = if pov.color.white then Side.Red else Side.Black
    val rawGame = (reviewBase \ "game").as[JsObject] - "winner"
    val nativeGame = (rawGame ++ Json.obj(
      "variant" -> Json.obj("key" -> variant.key, "name" -> variant.name, "short" -> variant.name),
      "player" -> pov.game.xiangqi.state.turn
    )).add("winner" -> pov.game.winner.map(p => if p.color.white then Side.Red else Side.Black))

    val nativePlayer = ((reviewBase \ "player").as[JsObject] ++ Json.obj(
      "color" -> orientation,
      "name" -> names(pov.color)
    ))
      .add("id" -> owner.option(pov.playerId))

    val nativeOpponent = ((reviewBase \ "opponent").as[JsObject] ++ Json.obj(
      "color" -> (if pov.opponent.color.white then Side.Red else Side.Black),
      "name" -> names(pov.opponent.color)
    ))

    val nativePref = (reviewBase \ "pref").asOpt[JsObject].getOrElse(Json.obj()) +
      ("moveEvent" -> Json.toJson(ctx.pref.moveEvent))

    val treeJson = (reviewBase \ "tree").as[JsObject] + ("metadata" -> Json.toJson(metadata))

    reviewBase ++ Json.obj(
      "game" -> nativeGame,
      "player" -> nativePlayer,
      "opponent" -> nativeOpponent,
      "orientation" -> orientation,
      "pref" -> nativePref,
      "userAnalysis" -> false,
      "tree" -> treeJson
    )

  def embed(gameId: GameId, color: Color) = embedReplayGame(gameId, color)

  def embedReplayGame(gameId: GameId, color: Color) = Anon:
    Found(
      env.game.gameRepo
        .pov(gameId, color)
        .map(_.filter(p => lila.xiangqi.VariantPolicy.communityContent(p.game.nativeVariant)))
    ): pov =>
      given EmbedContext = EmbedContext(summon[Context], defaultUiTheme = lila.pref.UiThemes.light.key)
      UserAnalysis
        .bootstrap(pov)(using env.user.lightUserApi.async, env.executor)
        .map: data =>
          Ok.rendered(views.boardViewer(data))

  def externalEngineList = ScopedBody(_.Engine.Read) { _ ?=> me ?=>
    env.analyse.externalEngine.list(me).map { list =>
      JsonOk(JsArray(list.map(lila.analyse.ExternalEngine.jsonWrites.writes)))
    }
  }

  def externalEngineShow(id: String) = ScopedBody(_.Engine.Read) { _ ?=> me ?=>
    Found(env.analyse.externalEngine.find(me, id)): engine =>
      JsonOk(lila.analyse.ExternalEngine.jsonWrites.writes(engine))
  }

  def externalEngineCreate = ScopedBody(_.Engine.Write) { ctx ?=> me ?=>
    HTTPRequest.bearer(ctx.req).so { bearer =>
      val tokenId = AccessToken.idFromPresented(bearer)
      bindForm(lila.analyse.ExternalEngine.form)(
        jsonFormError,
        data =>
          env.analyse.externalEngine.create(me, data, tokenId).map { engine =>
            Created(lila.analyse.ExternalEngine.jsonWrites.writes(engine))
          }
      )
    }
  }

  def externalEngineUpdate(id: String) = ScopedBody(_.Engine.Write) { ctx ?=> me ?=>
    Found(env.analyse.externalEngine.find(me, id)): engine =>
      bindForm(lila.analyse.ExternalEngine.form)(
        jsonFormError,
        data =>
          env.analyse.externalEngine.update(engine, data).map { engine =>
            JsonOk(lila.analyse.ExternalEngine.jsonWrites.writes(engine))
          }
      )
  }

  def externalEngineDelete(id: String) = AuthOrScoped(_.Engine.Write) { _ ?=> me ?=>
    env.analyse.externalEngine.delete(me, id).elseNotFound(jsonOkResult)
  }

  def externalEngineAnalyse(id: String) = AnonBodyOf(parse.json(100_000)): body =>
    externalInput[lila.analyse.ExternalEngineBroker.Request](body): input =>
      env.analyse.externalEngineBroker
        .analyse(id, input)
        .map:
          case Left(error) => Status(error.status)(jsonError(error.message))
          case Right(source) =>
            Ok.chunked(source.map(json => ByteString(Json.stringify(json) + "\n")))
              .as("application/x-ndjson")
              .withHeaders("Cache-Control" -> "no-store", "X-Accel-Buffering" -> "no")

  def externalEngineAcquire = AnonBodyOf(parse.json(4096)): body =>
    (body \ "providerSecret")
      .validate[String]
      .fold(
        _ => fuccess(BadRequest(jsonError("Missing provider credentials"))),
        secret =>
          fuccess(
            env.analyse.externalEngineBroker
              .acquire(secret)
              .fold(
                error => Status(error.status)(jsonError(error.message)),
                _.fold(NoContent)(JsonOk(_))
              )
          )
      )

  def externalEngineSubmit(id: String) = AnonBodyOf(parse.json(100_000)): body =>
    externalInput[lila.analyse.ExternalEngineBroker.Update](body): update =>
      fuccess(
        env.analyse.externalEngineBroker
          .submit(id, update)
          .fold(
            error => Status(error.status)(jsonError(error.message)),
            _ => NoContent
          )
      )

  private def externalInput[A: Reads](body: JsValue)(run: A => Fu[Result]): Fu[Result] =
    body
      .validate[A]
      .fold(
        errors => fuccess(BadRequest(jsonError(JsError.toJson(errors).toString))),
        run
      )
