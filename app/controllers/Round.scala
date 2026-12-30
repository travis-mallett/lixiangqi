package controllers

import play.api.libs.json.*
import play.api.mvc.*

import lila.app.{ *, given }
import lila.chat.Chat
import lila.common.Json.given
import scalalib.data.Preload
import lila.core.id.{ GameAnyId, GameFullId }
import lila.round.RoundGame.*
import lila.round.UrgentGames
import lila.tournament.Tournament as Tour
import lila.ui.Snippet

final class Round(
    env: Env,
    gameC: => Game,
    challengeC: => Challenge,
    analyseC: => Analyse,
    tournamentC: => Tournament,
    swissC: => Swiss,
    userC: => User
) extends LilaController(env)
    with lila.web.TheftPrevention:

  private case class PlayerPageData(
      simul: Option[lila.simul.Simul],
      chat: Option[Chat.GameOrEvent],
      cross: Option[lila.game.Crosstable.WithMatchup],
      playing: UrgentGames,
      bookmarked: Boolean,
      round: JsObject
  )

  private def playerPageData(
      pov: Pov,
      tour: Option[lila.tournament.GameView],
      users: Preload[lila.core.user.GameUsers]
  )(using ctx: Context): Fu[PlayerPageData] =
    for (simul, chat, cross, playing, bookmarked, data) <-
        (
          pov.game.simulId.so(env.simul.repo.find),
          getPlayerChat(pov.game, tour.map(_.tour)),
          ctx.noBlind.so(env.game.crosstableApi.withMatchup(pov.game)),
          pov.game.isSwitchable.so(otherPovs(pov.game)),
          env.bookmark.api.exists(pov.game, ctx.me),
          env.api.roundApi.player(pov.ref, users, tour)
        ).tupled
    yield
      simul.foreach(env.simul.api.onPlayerConnection(pov.game, ctx.me))
      PlayerPageData(simul, chat, cross, playing, bookmarked, data)

  private def renderPlayer(pov: Pov)(using ctx: Context): Fu[Result] =
    for
      tour <- env.tournament.api.gameView.player(pov)
      users <- env.user.api.gamePlayers(pov.game.userIdPair, pov.game.perfKey)
      _ = gameC.preloadUsers(users)
      res <- negotiateApi(
        html =
          if !pov.game.started then notFound
          else
            PreventTheft(pov):
              if pov.game.replayable then analyseC.replay(pov, userTv = none)
              else
                for
                  pageData <- playerPageData(pov, tour, Preload(users))
                  page <- renderPage(
                    views.round.player(
                      pov,
                      pageData.round,
                      tour = tour,
                      simul = pageData.simul,
                      cross = pageData.cross,
                      playing = pageData.playing,
                      chatOption = pageData.chat,
                      bookmarked = pageData.bookmarked
                    )
                  )
                yield Ok.rendered(page).noCache
        ,
        api = _ =>
          if isTheft(pov) then theftResponse
          else
            for
              data <- env.api.roundApi.player(pov.ref, Preload(users), tour)
              chat <- getPlayerChat(pov.game, none)
            yield Ok(data.add("chat", chat.flatMap(_.game).map(_.lines))).noCache
      )
    yield res.enforceCrossSiteIsolation

  def player(fullId: GameFullId) = Open:
    env.round.proxyRepo
      .pov(fullId)
      .flatMap:
        case Some(pov) => renderPlayer(pov).dmap(_.withHeaders("X-Robots-Tag" -> "noindex, nofollow"))
        case None => userC.tryRedirect(fullId.into(UserStr)).getOrElse(notFound)

  def playerBootstrap(fullId: GameFullId) = Open:
    env.round.proxyRepo
      .pov(fullId)
      .flatMap:
        case Some(pov) if pov.game.started =>
          PreventTheft(pov):
            for
              tour <- env.tournament.api.gameView.player(pov)
              users <- env.user.api.gamePlayers(pov.game.userIdPair, pov.game.perfKey)
              _ = gameC.preloadUsers(users)
              pageData <- playerPageData(pov, tour, Preload(users))
            yield Ok(
              views.round.playerBootstrap(
                pov,
                pageData.round,
                tour,
                pageData.simul,
                pageData.cross,
                pageData.playing,
                pageData.chat,
                pageData.bookmarked
              )
            ).noCache
        case _ => notFound

  def others(gameId: GameId) = Auth { ctx ?=> _ ?=>
    otherPovs(gameId, simul = false).map: games =>
      Ok.snip(views.round.ui.otherGames(games)).noCache
  }

  private def otherPovs(game: GameModel)(using Context): Fu[UrgentGames] =
    otherPovs(game.id, game.isSimul)

  private def otherPovs(gameId: GameId, simul: Boolean)(using ctx: Context): Fu[UrgentGames] =
    ctx.me.so: user =>
      for urgent <- env.round.proxyRepo.urgentGames(user)
      yield urgent.map:
        _.filter: pov =>
          pov.gameId != gameId && pov.game.isSwitchable && pov.game.isSimul == simul

  private def getNext(currentGame: GameModel)(urgent: UrgentGames) =
    urgent.value.find: pov =>
      pov.isMyTurn && (pov.game.hasClock || !currentGame.hasClock)

  def whatsNext(fullId: GameFullId) = Open:
    Found(env.round.proxyRepo.pov(fullId)): currentPov =>
      if currentPov.isMyTurn
      then Ok(Json.obj("nope" -> true))
      else
        otherPovs(currentPov.game)
          .map(getNext(currentPov.game))
          .map: next =>
            Ok(Json.obj("next" -> next.map(_.fullId)))

  def next(gameId: GameId) = Auth { ctx ?=> me ?=>
    Found(env.round.proxyRepo.game(gameId)): currentGame =>
      otherPovs(currentGame)
        .map(getNext(currentGame))
        .map(_.orElse(Pov(currentGame, me)))
        .flatMap:
          case Some(next) => renderPlayer(next)
          case None =>
            Redirect(currentGame.simulId match
              case Some(simulId) => routes.Simul.show(simulId)
              case None => routes.Round.watcher(gameId, Color.white))
  }

  def watcher(gameId: GameId, color: Color) = Open:
    if req.client.isCrawler
    then
      FoundPage(env.round.proxyRepo.gameIfPresentOrFetch(gameId)): game =>
        for
          _ <- gameC.preloadUsers(game)
          tour <- lila.round.ui.ReplayIndex.event(game).so(env.tournament.api.get)
        yield views.round.crawler(game.pov(color), tour)
    else
      env.round.proxyRepo
        .pov(gameId, color)
        .flatMap:
          case Some(pov) =>
            watch(getUserStr("pov").flatMap(user => Pov(pov.game, user.id)).getOrElse(pov))
          case None =>
            userC
              .tryRedirect(gameId.into(UserStr))
              .getOrElse(challengeC.showId(gameId.into(lila.challenge.ChallengeId)))

  private def isBlockedByPlayer(game: GameModel)(using Context) =
    game.isBeingPlayed.so(env.relation.api.isBlockedByAny(game.userIds))

  private[controllers] def explicitReplay(pov: Pov)(using Context): Fu[Result] =
    if playablePovForReq(pov.game).isDefined then analyseC.replay(pov, none)
    else
      isBlockedByPlayer(pov.game).flatMap(blocked => if blocked then notFound else analyseC.replay(pov, none))

  // only for humans; crawlers must be filtered out upstream
  private[controllers] def watch(pov: Pov, userTv: Option[UserModel] = None)(using
      ctx: Context
  ): Fu[Result] =
    playablePovForReq(pov.game) match
      case Some(player) if userTv.isEmpty => renderPlayer(pov.withColor(player.color))
      case _ if pov.game.variant == chess.variant.RacingKings && pov.color.black =>
        if userTv.isDefined then watch(!pov, userTv)
        else Redirect(routes.Round.watcher(pov.gameId, Color.white))
      case _ =>
        isBlockedByPlayer(pov.game).flatMap:
          if _ then notFound
          else
            negotiateApi(
              html =
                if pov.game.replayable then analyseC.replay(pov, userTv = userTv)
                else
                  for
                    users <- env.user.api.gamePlayers(pov.game.userIdPair, pov.game.perfKey)
                    _ = gameC.preloadUsers(users)
                    tour <- env.tournament.api.gameView.watcher(pov.game)
                    simul <- pov.game.simulId.so(env.simul.repo.find)
                    chat <- getWatcherChat(pov.game)
                    crosstable <- ctx.noBlind.so(env.game.crosstableApi.withMatchup(pov.game))
                    bookmarked <- env.bookmark.api.exists(pov.game, ctx.me)
                    tv = userTv.map: u =>
                      lila.round.OnTv.User(u.id)
                    data <- env.api.roundApi.watcher(pov.ref, users, tour, tv)
                    page <- renderPage:
                      views.round.watcher(
                        pov,
                        data,
                        tour.map(_.tourAndTeamVs),
                        simul,
                        crosstable,
                        userTv = userTv,
                        chatOption = chat,
                        bookmarked = bookmarked
                      )
                  yield Ok.rendered(page)
              ,
              api = _ =>
                for
                  users <- env.user.api.gamePlayers(pov.game.userIdPair, pov.game.perfKey)
                  tour <- env.tournament.api.gameView.watcher(pov.game)
                  data <- env.api.roundApi.watcher(pov.ref, users, tour, tv = none)
                  analysis <- env.analyse.analyser.get(pov.game)
                  chat <- getWatcherChat(pov.game)
                yield Ok:
                  data
                    .add("chat" -> chat.map(_.lines))
                    .add("analysis" -> analysis.map(a => lila.analyse.JsonView.mobile(pov.game, a)))
            ).dmap(_.noCache)

  private[controllers] def getWatcherChat(
      game: GameModel
  )(using ctx: Context): Fu[Option[lila.chat.UserChat.Mine]] = {
    (ctx.noBot || ctx.userId.exists(game.userIds.has)) &&
    (ctx.isAuth || req.client.isHuman) && {
      game.finishedOrAborted || !ctx.userId.exists(game.userIds.has)
    }
  }.optionFu:
    env.chat.api.userChat.findMine(ChatId(s"${game.id}/w"), !game.justCreated)

  private[controllers] def getPlayerChat(game: GameModel, tour: Option[Tour])(using
      ctx: Context
  ): Fu[Option[Chat.GameOrEvent]] =
    import lila.core.chat.PublicSource
    def toEventChat(source: PublicSource)(c: lila.chat.UserChat.Mine) =
      Chat
        .GameOrEvent:
          Right(c.truncate(100) -> source)
        .some
    (game.tournamentId, game.simulId, game.swissId) match
      case (Some(tid), _, _) =>
        val hasChat = ctx.isAuth && tour.forall(tournamentC.canHaveChat(_, none))
        hasChat.so(
          env.chat.api.userChat.cached
            .findMine(tid.into(ChatId))
            .dmap(toEventChat(PublicSource.Tournament(tid)))
        )
      case (_, Some(sid), _) =>
        env.chat.api.userChat.cached.findMine(sid.into(ChatId)).dmap(toEventChat(PublicSource.Simul(sid)))
      case (_, _, Some(sid)) =>
        env.swiss.api
          .roundInfo(sid)
          .flatMapz(swissC.canHaveChat)
          .flatMapz:
            env.chat.api.userChat.cached
              .findMine(sid.into(ChatId))
              .dmap(toEventChat(PublicSource.Swiss(sid)))
      case _ =>
        game.hasChat.so:
          for
            chat <- env.chat.api.playerChat.findIf(game.id.into(ChatId), !game.justCreated)
            lines <- env.chat.json.asyncLines(chat)
          yield Chat
            .GameOrEvent:
              Left:
                Chat.Restricted(chat, lines, restricted = game.sourceIs(_.Lobby) && ctx.isAnon)
            .some

  def sides(gameId: GameId, color: Color) = Open:
    FoundSnip(env.round.proxyRepo.pov(gameId, color)): pov =>
      (
        env.tournament.api.gameView.withTeamVs(pov.game),
        pov.game.simulId.so(env.simul.repo.find),
        env.game.gameRepo.initialFen(pov.game),
        env.game.crosstableApi.withMatchup(pov.game),
        env.bookmark.api.exists(pov.game, ctx.me)
      ).flatMapN: (tour, simul, initialFen, crosstable, bookmarked) =>
        Snippet(views.game.sides(pov, initialFen, tour, crosstable, simul, bookmarked = bookmarked))

  def writeNote(gameId: GameId) = AuthBody { ctx ?=> me ?=>
    bindForm(env.round.noteApi.form)(
      _ => BadRequest,
      text => env.round.noteApi.set(gameId, me, text.trim.take(10000)).inject(jsonOkResult)
    )
  }

  def readNote(gameId: GameId) = Auth { _ ?=> me ?=>
    env.round.noteApi.get(gameId, me).dmap { Ok(_) }
  }

  def continue(id: GameId, mode: String) = Open:
    Found(env.game.gameRepo.game(id)): game =>
      Redirect:
        "%s?fen=%s#%s".format(
          routes.Lobby.home,
          get("fen") | game.position.fen,
          mode
        )

  def janggiFormation(fullId: GameFullId, choice: Int) = Open:
    Found(env.round.proxyRepo.pov(fullId)): pov =>
      if !ownedPovForReq(pov.game).contains(pov) then theftResponse
      else if choice < 0 || choice > 3 then BadRequest
      else
        val reply = scala.concurrent.Promise[Unit]()
        env.round.roundApi
          .tell(pov.gameId, lila.core.round.RoundBus.JanggiFormation(pov.playerId, choice, reply))
        reply.future.map(_ => NoContent).recover { case _: lila.core.round.ClientError => Conflict }

  def banqiComputer(fullId: GameFullId, ply: Int, move: String) = Open:
    Found(env.round.proxyRepo.pov(fullId)): pov =>
      if !ownedPovForReq(pov.game).contains(pov) then theftResponse
      else if !pov.game.isBanqi || !pov.opponent.isAi || pov.game.ranked then BadRequest
      else
        lila.xiangqi.Xiangqi.Uci.from(move) match
          case Left(_) => BadRequest
          case Right(uci) =>
            val reply = scala.concurrent.Promise[Unit]()
            env.round.roundApi
              .tell(pov.gameId, lila.core.round.RoundBus.BanqiComputerPlay(pov.playerId, ply, uci, reply))
            reply.future.map(_ => NoContent).recover { case _: lila.core.round.ClientError => Conflict }

  def resign(fullId: GameFullId) = Open:
    Found(env.round.proxyRepo.pov(fullId)): pov =>
      val redirection = fuccess(Redirect(routes.Lobby.home))
      if isTheft(pov) then
        lila.round.logger.warn(s"theft resign $fullId ${ctx.ip}")
        redirection
      else
        env.round.resign(pov)
        org.apache.pekko.pattern.after(500.millis, env.system.scheduler)(redirection)

  def mini(gameId: GameId, color: Color) = Open:
    FoundSnip(
      env.round.proxyRepo
        .povIfPresent(gameId, color)
        .orElse(env.game.gameRepo.pov(gameId, color))
    )(pov => Snippet(views.game.mini(pov)))

  def miniFullId(fullId: GameFullId) = Open:
    FoundSnip(env.round.proxyRepo.povIfPresent(fullId).orElse(env.game.gameRepo.pov(fullId))): pov =>
      Snippet(views.game.mini(pov))

  def minis(ids: String) = Anon:
    val gameIds = ids.split(',').take(64).toList.flatMap(GameId.from)
    for games <- env.round.proxyRepo.gamesIfPresentOrFetch(gameIds)
    yield Ok.snip(views.game.mini.many(games))

  def apiAddTime(anyId: GameAnyId, seconds: Int) = Scoped(_.Challenge.Write) { _ ?=> me ?=>
    import lila.core.round.Moretime
    env.round.proxyRepo
      .pov(anyId.gameId, me)
      .flatMap:
        _.so: pov =>
          env.round.moretimer
            .isAllowedIn(pov.game, Preload.none, force = true)
            .map:
              if _ then
                env.round.roundApi.tell(pov.gameId, Moretime(pov.playerId, seconds.seconds, force = true))
                jsonOkResult
              else BadRequest(jsonError("This game doesn't allow giving time"))
  }

  def help = Open:
    Ok.snip(lila.web.ui.help.round(ctx.kid.no))
