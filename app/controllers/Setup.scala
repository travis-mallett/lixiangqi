package controllers

import chess.format.BoardFen
import play.api.libs.json.Json
import play.api.mvc.{ EssentialAction, Result }

import lila.app.{ *, given }
import lila.common.HTTPRequest
import lila.core.socket.Sri
import lila.core.id.GameAnyId
import lila.game.AnonCookie
import lila.setup.Processor.HookResult
import lila.xiangqi.Xiangqi

final class Setup(
    env: Env,
    challengeC: => Challenge
) extends LilaController(env)
    with lila.web.TheftPrevention:

  import env.setup.{ forms, processor }

  private def withKidsOwner(f: String => Fu[Result])(using ctx: Context): Fu[Result] =
    if ctx.me.exists(!_.kid.yes) then fuccess(Forbidden(jsonError("Kid mode required")))
    else
      lila.setup.KidsBots.owner(ctx.userId, ctx.req.headers.get("X-Kids-Guest")) match
        case None => fuccess(BadRequest(jsonError("Missing guest identity")))
        case Some(owner) =>
          f(owner).recover:
            case e: IllegalArgumentException => BadRequest(jsonError(e.getMessage))

  def kidsBotProfile = AnonOrScoped(_.Mobile.Play): ctx ?=>
    withKidsOwner(owner =>
      env.setup.kidsBots.profile(owner).map(j => Ok(j).withHeaders(CACHE_CONTROL -> "no-store"))
    )

  def kidsBotStart = AnonOrScopedBody(parse.anyContent)(_.Mobile.Play): ctx ?=>
    NoBot:
      limit.setupPost(ctx.ip, rateLimited):
        withKidsOwner: owner =>
          val fields =
            ctx.body.body.asFormUrlEncoded.getOrElse(Map.empty).flatMap((k, v) => v.headOption.map(k -> _))
          lila.setup.KidsBots.request(fields) match
            case Left(error) => fuccess(BadRequest(jsonError(error)))
            case Right(request) =>
              env.setup.kidsBots
                .start(owner, request)
                .map(j => Created(j).withHeaders(CACHE_CONTROL -> "no-store"))

  def kidsBotAssist(id: GameAnyId) = AnonOrScopedBody(parse.anyContent)(_.Mobile.Play): ctx ?=>
    withKidsOwner(owner => env.setup.kidsBots.assist(owner, id.gameId).inject(jsonOkResult))

  def kidsBotResult(id: GameAnyId) = AnonOrScopedBody(parse.anyContent)(_.Mobile.Play): ctx ?=>
    withKidsOwner(owner =>
      env.setup.kidsBots.reconcile(owner, id.gameId).map(j => Ok(j).withHeaders(CACHE_CONTROL -> "no-store"))
    )

  // Share the website's validated setup, game creation and engine orchestration.
  // Account games return a public ID; only guests need a private player capability.
  def mobileAi = AnonOrScopedBody(parse.anyContent)(_.Mobile.Play): ctx ?=>
    NoBot:
      limit.setupPost(ctx.ip, rateLimited):
        bindForm(forms.mobileAi)(
          doubleJsonFormError,
          config =>
            processor
              .ai(config)
              .map: pov =>
                Created(Json.obj("id" -> ctx.userId.fold(pov.fullId.value)(_ => pov.gameId.value)))
                  .withHeaders(CACHE_CONTROL -> "no-store")
        )

  def mobileAiStats = AnonOrScoped(_.Mobile.Play): ctx ?=>
    env.setup.aiStats
      .get(ctx.userId, lila.core.game.AiLevel.customLevels)
      .map: levels =>
        Ok(Json.obj("levels" -> levels.map: level =>
          Json
            .obj("level" -> level.level, "registered" -> statsJson(level.registered))
            .add("mine", level.mine.map(statsJson)))).withHeaders(CACHE_CONTROL -> "no-store")

  def ai = OpenBody:
    limit.setupBotAi(ctx.userId | UserId(""), rateLimited, cost = ctx.me.exists(_.isBot).so(1)):
      limit.setupPost(ctx.ip, rateLimited):
        bindForm(forms.ai)(
          doubleJsonFormError,
          config =>
            processor.ai(config).flatMap { pov =>
              negotiateApi(
                html = redirectPov(pov),
                api = _ => env.api.roundApi.player(pov.ref, scalalib.data.Preload.none, none).map(Created(_))
              )
            }
        )

  def aiStats = Open:
    env.setup.aiStats
      .get(ctx.userId)
      .map: levels =>
        Ok:
          Json.obj(
            "levels" -> levels.map: level =>
              Json
                .obj(
                  "level" -> level.level,
                  "registered" -> statsJson(level.registered)
                )
                .add("mine", level.mine.map(statsJson))
          )

  def friend(userId: Option[UserStr]) =
    OpenOrScopedBody(parse.anyContent)(_.Mobile.Play): ctx ?=>
      limit.setupPost(ctx.ip, rateLimited):
        bindForm(forms.friend)(
          doubleJsonFormError,
          config =>
            for
              origUser <- ctx.user.traverse(
                env.user.perfsRepo
                  .withPerf(_, config.perfType, config.accountTrack)
              )
              destUser <- userId.so(
                env.user.api
                  .enabledWithPerf(_, config.perfType, config.accountTrack)
              )
              denied <- destUser.so(u => env.challenge.granter.isDenied(u.user, config.perfKey.some))
              result <- denied match
                case Some(denied) =>
                  val message = lila.challenge.ChallengeDenied.translated(denied)
                  negotiate(
                    // 403 tells setupCtrl.ts to close the setup modal
                    forbiddenJson(message), // TODO test
                    JsonBadRequest(message)
                  )
                case None
                    if config.rated.yes && (userId.isDefined && destUser.isEmpty ||
                      destUser.exists(u =>
                        !u.user.rankable || u.user.isBot || origUser.exists(o =>
                          o.id == u.id ||
                            !o.rank.zip(u.rank).exists((a, b) => (a.matchingGroup - b.matchingGroup).abs <= 1)
                        )
                      )) =>
                  fuccess(
                    JsonBadRequest(
                      "Rated challenges require eligible members in the same or adjacent rank groups"
                    )
                  )
                case None =>
                  import lila.challenge.Challenge.*
                  (origUser, ctx.req.sid)
                    .match
                      case (Some(orig), _) => toRegistered(orig).some
                      case (_, Some(sid)) => Challenger.Anonymous(sid).some
                      case _ if HTTPRequest.isLichobile(ctx.req) => Challenger.Open.some
                      case _ => none
                    .so: challenger =>
                      val timeControl = makeTimeControl(
                        config.makeClock,
                        config.makeDaysPerTurn,
                        config.makeMoveTimeLimit
                      )
                      env.game.idGenerator.game.flatMap: gameId =>
                        val challenge = lila.challenge.Challenge.make(
                          gameId = gameId,
                          variant = config.variant,
                          gameVariant = config.gameVariant,
                          initialFen = config.fen,
                          timeControl = timeControl,
                          rated = config.rated,
                          color = config.color.name,
                          challenger = challenger,
                          destUser = destUser,
                          rematchOf = none,
                          ruleset = config.effectiveRuleset
                        )
                        env.challenge.api
                          .create(challenge)
                          .flatMap:
                            if _ then
                              negotiate(
                                Redirect(routes.Round.watcher(challenge.gameId, Color.white)),
                                challengeC.showId(challenge.id, justCreated = true)
                              )
                            else
                              negotiate(
                                Redirect(routes.Lobby.home),
                                JsonBadRequest("Challenge not created")
                              )
            yield result
        )

  private def hookResponse(res: HookResult) = res match
    case HookResult.Created(id) =>
      JsonOk:
        Json.obj(
          "ok" -> true,
          "hook" -> Json.obj("id" -> id)
        )
    case HookResult.Refused => JsonBadRequest(("Game was not created"))

  def hook(sri: Sri) = OpenOrScopedBody(parse.anyContent)(_.Mobile.Play, _.Web.Mobile, _.Web.Takex3): ctx ?=>
    NoBot:
      NoPlaybanOrCurrent:
        bindForm(forms.hook)(
          doubleJsonFormError,
          userConfig =>
            limit.setupPost(req.ipAddress, rateLimited):
              limit.setupAnonHook(req.ipAddress, rateLimited, cost = ctx.isAnon.so(1)):
                for
                  me <- ctx.user.traverse(env.user.api.withPerfs)
                  blocking <- ctx.userId.so(env.relation.api.fetchBlocking)
                  res <- processor.hook(
                    userConfig,
                    sri,
                    req.sid,
                    lila.core.pool.Blocking(blocking),
                    ctx.body.body.asFormUrlEncoded.flatMap(_.get("trafficAttempt").flatMap(_.headOption))
                  )(using me)
                yield hookResponse(res)
        )

  def ratedHook(sri: Sri, requestId: String, poolId: Option[String]) = AuthOrScopedBody(_.Mobile.Play) {
    ctx ?=> me ?=>
      if !validHookRequest(requestId) then fuccess(BadRequest)
      else if poolId.isEmpty then
        lila.common.Bus.pub(lila.lobby.SetupBus.CancelRatedHook(sri, me.value.id, requestId))
        fuccess(NoContent)
      else
        NoBot:
          NoPlaybanOrCurrent:
            limit.setupPost(ctx.ip, rateLimited):
              lila.pool.PoolList.homepage.find(p => poolId.contains(p.id.value) && p.ranked) match
                case Some(pool) if validHookRequest(requestId) =>
                  env.mayPlayRatedFriend
                    .exec(me)
                    .flatMap:
                      case false => fuccess(Forbidden(jsonError("Rated play is unavailable")))
                      case true =>
                        for
                          user <- env.user.api.withPerfs(me.value)
                          blocking <- env.relation.api.fetchBlocking(me)
                          result <- processor.hook(
                            lila.setup.HookConfig(
                              chess.variant.Standard,
                              lila.setup.TimeMode.RealTime,
                              pool.clock.limitInMinutes,
                              pool.clock.incrementSeconds,
                              pool.moveTimeLimit,
                              scalalib.model.Days(1),
                              lila.lobby.TriColor.Random,
                              pool.gameVariant
                            ),
                            sri,
                            ctx.req.sid,
                            lila.core.pool.Blocking(blocking),
                            rankTrack = pool.rankTrack,
                            requestId = Some(requestId)
                          )(using Some(user))
                        yield hookResponse(result)
                case _ => fuccess(BadRequest(jsonError("Invalid rated offer")))
  }

  private def validHookRequest(id: String): Boolean = id.matches("[a-f0-9-]{36}")

  def like(sri: Sri, gameId: GameId) = OpenOrScoped(_.Mobile.Play):
    NoBot:
      limit.setupPost(ctx.ip, rateLimited):
        NoPlaybanOrCurrent:
          Found(env.game.gameRepo.game(gameId)): game =>
            for
              orig <- ctx.user.traverse(env.user.api.withPerfs)
              blocking <- ctx.userId.so(env.relation.api.fetchBlocking)
              hookConfig = lila.setup.HookConfig.default(ctx.isAuth)
              updatedHookConfig = hookConfig.updateFrom(game)
              allBlocking = lila.core.pool.Blocking(blocking ++ game.userIds)
              hookResult <- processor.hook(updatedHookConfig, sri, ctx.req.sid, allBlocking)(using orig)
            yield hookResponse(hookResult)

  def boardApiHook = WithBoardApiHookAuthor { (author, reqSri) => ctx ?=>
    NoPlaybanOrCurrent:
      forms
        .boardApiHook:
          ctx.isMobileOauth || ctx.isTakex3 || (ctx.isAnon && HTTPRequest.isLichessMobile(ctx.req))
        .bindFromRequest()
        .fold(
          doubleJsonFormError,
          config =>
            for
              me <- ctx.me.so(env.user.api.withPerfs)
              blocking <- ctx.me.so(env.relation.api.fetchBlocking(_))
              sri = orUserSri(author)
              _ = lila.mon.lobby.hook
                .apiCreate:
                  if ctx.isMobileOauth then env.oAuth.signedClients.mobile.clientId.value
                  else if ctx.isTakex3 then env.oAuth.signedClients.takex3.clientId.value
                  else "other"
                .increment()
              forcedColor <- env.lobby.boardApiHookStream.mustPlayAsColor(config.color)
              res <- forcedColor.match
                case Some(forced) => fuccess(JsonBadRequest(s"You must also play some games as $forced"))
                case None =>
                  config
                    .hook(reqSri | sri, me, sid = sri.value.some, lila.core.pool.Blocking(blocking))
                    .match
                      case Left(hook) =>
                        limit.setupPost(req.ipAddress, rateLimited):
                          limit
                            .boardApiConcurrency(author.map(_.id))(
                              env.lobby.boardApiHookStream(hook.copy(boardApi = true))
                            )(jsOptToNdJson)
                            .toFuccess
                      case Right(Some(seek)) =>
                        author match
                          case Left(_) => JsonBadRequest("Anonymous users cannot create seeks").toFuccess
                          case Right(me) =>
                            env.setup.processor.createSeekIfAllowed(seek, me.id).map {
                              case HookResult.Refused => JsonBadRequest("Already playing too many games")
                              case HookResult.Created(id) => Ok(Json.obj("id" -> id))
                            }
                      case Right(None) => notFoundJson().toFuccess
            yield res
        )
  }

  def boardApiHookCancel = WithBoardApiHookAuthor { (author, reqSri) => _ ?=>
    env.lobby.boardApiHookStream.cancel(orUserSri(author), reqSri)
    NoContent
  }

  private def orUserSri(author: Either[Sri, lila.user.User]): Sri =
    author.fold(identity, u => Sri(s"user:${u.id}"))

  private def WithBoardApiHookAuthor(
      f: (Either[Sri, lila.user.User], Option[Sri]) => BodyContext[?] ?=> Fu[Result]
  ): EssentialAction =
    AnonOrScopedBody(parse.anyContent)(_.Board.Play, _.Web.Mobile, _.Web.Takex3): ctx ?=>
      NoBot:
        val requested = ctx.req.queryString.get("sri")
        val reqSri = requested.flatMap(Sri.parseQuery)
        if requested.isDefined && reqSri.isEmpty then fuccess(BadRequest)
        else
          ctx.me match
            case Some(u) => f(Right(u), reqSri)
            case None =>
              reqSri match
                case Some(sri) => f(Left(sri), reqSri)
                case None => JsonBadRequest("Authentication required")

  def validateFen = Open:
    get("fen").map(Xiangqi.Fen.fromExternal).filter(Xiangqi.Fen.isValid) match
      case None => fuccess(BadRequest)
      case Some(fen) =>
        lila.xiangqi.XiangqiRules
          .position(Xiangqi.Position(initialFen = fen))
          .fold(
            _ => BadRequest,
            state =>
              val color = if state.turn == Xiangqi.Side.Red then Color.white else Color.black
              Ok.snip(views.analyse.ui.miniSpan(BoardFen(state.fen.takeWhile(_ != ' ')), color))
          )
          .toFuccess

  def apiAi = ScopedBody(_.Challenge.Write, _.Bot.Play, _.Board.Play, _.Web.Mobile, _.Web.Takex3) {
    ctx ?=> me ?=>
      limit.setupBotAi(me, rateLimited, cost = me.isBot.so(1)):
        limit.setupPost(req.ipAddress, rateLimited):
          bindForm(forms.api.ai)(
            doubleJsonFormError,
            config =>
              processor.apiAi(config).map { pov =>
                val json = env.game.jsonView.apiAiNewGame(pov, config.fen)
                Created(json).as(JSON)
              }
          )
  }

  private[controllers] def redirectPov(pov: Pov)(using ctx: Context) =
    val redir = Redirect(routes.Round.watcher(pov.gameId, Color.white))
    if ctx.isAuth then redir
    else
      redir.withCookies(
        env.security.lilaCookie.cookie(
          AnonCookie.name,
          pov.playerId.value,
          maxAge = AnonCookie.maxAge.some,
          httpOnly = false.some
        )
      )

  private def statsJson(stats: lila.setup.AiStats) =
    Json.obj(
      "wins" -> stats.wins,
      "draws" -> stats.draws,
      "losses" -> stats.losses,
      "games" -> stats.games
    )
