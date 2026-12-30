package lila.round

import chess.{ ByColor, Centis, Color }
import org.apache.pekko.actor.Scheduler
import play.api.libs.json.*
import scalalib.actor.AsyncActor

import lila.core.round.*
import lila.core.socket.{ GetVersion, SocketSend, SocketVersion, makeMessage, userLag }
import lila.game.GameExt.*
import lila.game.{ Event, GameRepo, Player as GamePlayer, Progress }
import lila.room.RoomSocket.{ Protocol as RP, * }
import lila.round.RoundGame.*
import lila.mon.extensions.*

final private class RoundAsyncActor(
    dependencies: RoundAsyncActor.Dependencies,
    gameId: GameId,
    socketSend: SocketSend,
    putUserLag: userLag.Put,
    private var version: SocketVersion
)(using Executor, Scheduler)(using proxy: GameProxy)
    extends AsyncActor(RoundAsyncActor.monitor):

  import RoundSocket.Protocol
  import RoundAsyncActor.*
  import dependencies.*

  private var takebackBoard: Option[TakebackBoard] = None

  private lazy val aiTurns = AiTurnCoordinator(
    scheduleDue = scheduleAiMove,
    tooManyPlies = () => this ! TooManyPlies
  )

  private def scheduleAiMove(delay: FiniteDuration, key: lila.core.fishnet.AiTurnKey): Unit =
    summon[Scheduler].scheduleOnce(delay):
      this ! AiMoveDue(key)

  private var mightBeSimul = true // until proven otherwise

  final private class Player(color: Color):

    private var offlineSince: Option[Long] = nowMillis.some
    // whether the player closed the window intentionally
    private var bye: Boolean = false
    private var botConnections: Int = 0

    def botConnected = botConnections > 0

    var userId = none[UserId]
    var goneWeight = 1f

    def isOnline = offlineSince.isEmpty || botConnected

    def setOnline(on: Boolean): Unit =
      proxy.withGameOptionSync: g =>
        isLongGone.mapz:
          if g.forceResignableNow then notifyGone(g.pov(color), gone = !on)
        if on && !isOnline then publishBoardBotGone(g.pov(color), none)
      offlineSince = if on then None else offlineSince.orElse(nowMillis.some)
      bye = bye && !on
    def setBye(): Unit =
      bye = true

    private def isHostingSimul: Fu[Boolean] = mightBeSimul.so(userId).so(simulApi.resolve().isSimulHost)

    private def timeoutMillis: Long = {
      val base = {
        if bye then RoundSocket.ragequitTimeout
        else
          proxy.withGameOptionSync { g =>
            RoundSocket.povDisconnectTimeout(g.pov(color))
          } | RoundSocket.disconnectTimeout
      }.toMillis * goneWeight
      base.atLeast(RoundSocket.ragequitTimeout.toMillis.toFloat)
    }.toLong

    def isLongGone: Fu[Boolean] = {
      !botConnected && offlineSince.exists(_ < (nowMillis - timeoutMillis))
    }.so(isHostingSimul.not)

    def showMillisToGone: Fu[Option[Long]] =
      if botConnected then fuccess(none)
      else
        val now = nowMillis
        offlineSince
          .filter: since =>
            bye || (now - since) > 5000
          .so: since =>
            isHostingSimul.map: x =>
              (!x).option(timeoutMillis + since - now)

    def setBotConnected(v: Boolean): Unit =
      val wasConnected = botConnected
      botConnections = Math.max(0, botConnections + (if v then 1 else -1))
      if !wasConnected && botConnected then
        bye = false
        proxy.withGameOptionSync: game =>
          if game.forceResignableNow then notifyGone(game.pov(color), gone = false)
          publishBoardBotGone(game.pov(color), none)
      else if wasConnected && !botConnected then
        // A stream kept this player online. Begin their disconnect grace now,
        // while preserving a browser connection represented by None.
        offlineSince = offlineSince.map(_ => nowMillis)
        bye = false
  end Player

  private val players = ByColor(Player(_))

  export proxy.{ game as getGame, update as updateGame, flushProgress as flushGame }

  val process: AsyncActor.ReceiveAsync =

    case SetGameInfo(game, goneWeights) =>
      fuccess:
        players.mapWithColor: (color, player) =>
          player.userId = game.player(color).userId
          player.goneWeight = goneWeights(color)
        mightBeSimul = game.isSimul
        aiTurns.observe(game)

    // socket stuff

    case ByePlayer(playerId) =>
      proxy.withPov(playerId):
        _.so: pov =>
          fuccess(players(pov.color).setBye())

    case GetVersion(promise) =>
      fuccess:
        promise.success(version)
    case SetVersion(v) =>
      fuccess:
        version = v

    case RoomCrowd(white, black) =>
      fuccess:
        players.white.setOnline(white)
        players.black.setOnline(black)

    case RoundBus.IsOnGame(color, promise) =>
      fuccess:
        promise.success(players(color).isOnline)

    case GetSocketStatus(promise) =>
      getSocketStatus.tap(promise.completeWith)

    case GetGameAndSocketStatus(promise) =>
      (getSocketStatus, getGame)
        .mapN: (socket, game) =>
          GameAndSocketStatus(game.err(s"Game $gameId not found"), socket)
        .tap(promise.completeWith)

    case HasUserId(userId, promise) =>
      fuccess:
        promise.success:
          players.exists: player =>
            userId.is(player.userId) && player.isOnline

    case lila.chat.RoundLine(line, json, watcher) =>
      fuccess:
        publish(List(line match
          case l: lila.chat.UserLine => Event.UserMessage(json, l.troll, watcher)
          case _: lila.chat.PlayerLine => Event.PlayerMessage(json)))

    case Protocol.In.HoldAlert(fullId, ip, mean, sd) =>
      handle(fullId.playerId): pov =>
        for
          has <- gameRepo.hasHoldAlert(pov)
          _ <- has.not.so:
            logger.info:
              s"hold alert $ip https://lixiangqi.org/${pov.gameId}/${pov.color.name}#${pov.game.ply} ${pov.player.userId | "anon"} mean: $mean SD: $sd"
            lila.mon.cheat.holdAlert.increment()
            gameRepo.setHoldAlert(pov, GamePlayer.HoldAlert(ply = pov.game.ply, mean = mean, sd = sd)).void
        yield Nil

    case lila.tree.AnalysisProgress(_, payload) =>
      fuccess:
        socketSend.exec:
          RP.Out.tellRoom(roomId, makeMessage("analysisProgress", payload()))

    // round stuff

    case p: HumanPlay =>
      val played = handleMove(p.playerId, p.promise): pov =>
        if !p.isCurrent(pov.game) then fufail(ClientError("Stale move revision"))
        else if pov.player.isAi then fufail(ClientError(s"player $pov can't play AI"))
        else
          recordLag(pov)
          player.human(p, this)(pov)
      played.chronometer.lap
        .addEffects(
          _ =>
            if p.promise.isEmpty then
              socketSend.exec(Protocol.Out.resyncPlayer(GameFullId(gameId, p.playerId))),
          lap =>
            lila.mon.round.move.time.record(lap.nanos)
            MoveLatMonitor.recordMicros(lap.micros)
        )
        .recover(errorHandler("human play"))

    case p: RoundBus.JanggiFormation =>
      val result = proxy.withPov(p.playerId):
        case Some(pov)
            if pov.game.hasCorrespondenceClock && pov.game.janggiSetupColor.contains(pov.color) &&
              pov.game.outoftime(withGrace = true) =>
          finisher
            .outOfTime(pov.game)
            .map: events =>
              publish(events)
              throw ClientError("The formation deadline has passed")
        case Some(pov) if pov.game.playable && !pov.player.isAi =>
          val side =
            if pov.color.white then lila.xiangqi.Xiangqi.Side.Red else lila.xiangqi.Xiangqi.Side.Black
          lila.xiangqi.JanggiRules.formation(pov.game.xiangqi, side, p.choice) match
            case Left(error) => fufail(ClientError(error))
            case Right(setup) =>
              val ready =
                if pov.opponent.isAi then lila.xiangqi.JanggiRules.botFormation(setup, !side) else setup
              val next = pov.game.copy(xiangqi = ready, movedAt = nowInstant)
              proxy
                .save(Progress(pov.game, next, Nil))
                .flatMap(_ => proxy.flushProgress())
                .map: _ =>
                  publish(List(Event.Reload))
                  if !next.isCorrespondence then RoundSocket.reloadPlaying(next)
                  aiTurns.observe(next)
                  next.firstMoveDeadlineMillis.foreach: deadline =>
                    summon[Scheduler]
                      .scheduleOnce((deadline - nowMillis).atLeast(0L).millis)(this ! NoStart(deadline))
        case _ => fufail(ClientError("Janggi setup is unavailable"))
      p.reply.completeWith(result)
      result.recover(errorHandler("Janggi formation"))

    case p: RoundBus.BanqiComputerPlay =>
      handleMove(p.playerId, Some(p.promise)): owner =>
        if owner.game.isBanqi && owner.opponent.isAi && !owner.player.isAi && !owner.game.ranked &&
          owner.game.ply.value == p.expectedPly
        then player.bot(p.uci, p.receivedAt, this)(owner.flip)
        else fufail(ClientError("Stale or ineligible Banqi computer turn"))
      .recover(errorHandler("Banqi computer play"))

    case p: RoundBus.BotPlay =>
      handleMove(p.playerId, p.promise)(player.bot(p.uci, p.receivedAt, this, p.fromBot))
        .recover(errorHandler("bot play"))

    case RoundBus.FishnetPlay(uci, hash, receivedAt) =>
      handle: game =>
        player.fishnet(this, game, hash, uci, receivedAt)
      .mon(lila.mon.round.move.time)

    case RoundBus.FishnetPlayV2(uci, turnKey, requestId, receivedAt) =>
      handle: game =>
        if aiTurns.accepts(game, turnKey, requestId) then
          player.fishnetV2(this, game, turnKey, uci, receivedAt)
        else
          lila.mon.fishnet.aiMove.staleResult.increment()
          logger.debug(s"Ignoring stale AI result ${turnKey.value.take(12)} for $gameId")
          fuccess(Nil)
      .mon(lila.mon.round.move.time)

    case RoundBus.FishnetFailureV2(turnKey, requestId, code) =>
      proxy.withGame: game =>
        fuccess:
          if aiTurns.accepts(game, turnKey, requestId) then
            lila.mon.fishnet.aiMove.failure.increment()
            logger.warn(s"AI work ${requestId.value} failed for $gameId: $code")
            aiTurns.failed(game, turnKey, requestId, retryImmediately = code != "lease_busy")

    case RoundBus.Abort(playerId) =>
      handle(playerId): pov =>
        pov.game.abortableByUser.so(finisher.abort(pov))

    case RoundBus.Resign(playerId) =>
      handle(playerId): pov =>
        pov.game.resignable
          .so(
            if RoundGame.cannotLose(pov) then finisher.other(pov.game, _.InsufficientMaterialClaim, None)
            else finisher.other(pov.game, _.Resign, Some(!pov.color))
          )

    case ResignAi =>
      handleAi: pov =>
        pov.game.resignable.so(finisher.other(pov.game, _.Resign, Some(!pov.color)))

    case GoBerserk(color, promise) =>
      handle(color): pov =>
        val berserked = pov.game.goBerserk(color)
        for
          events <- berserked.so: progress =>
            for
              _ <- proxy.save(progress)
              _ <- gameRepo.goBerserk(pov)
              _ = lila.common.Bus.publishDyn(
                lila.game.actorApi.BoardBerserk(progress.game),
                lila.game.actorApi.BoardBerserk.makeChan(gameId)
              )
            yield progress.events
          _ = promise.success(berserked.isDefined)
        yield events

    case Blindfold(playerId, value) =>
      handle(playerId): pov =>
        val progress = pov.game.setBlindfold(pov.color, value)
        (proxy.save(progress) >> gameRepo.setBlindfold(pov, value)).inject(Nil)

    case RoundBus.ResignForce(playerId) =>
      handle(playerId): pov =>
        pov.mightClaimWin.so:
          players(!pov.color).isLongGone.flatMap:
            if _ then
              finisher.rageQuit(
                pov.game,
                Some(pov.color).ifFalse:
                  pov.game.position.insufficient:
                    if pov.color == chess.White then lila.xiangqi.Xiangqi.Side.Red
                    else lila.xiangqi.Xiangqi.Side.Black
              )
            else fuccess(List(Event.Reload))

    case RoundBus.DrawForce(playerId) =>
      handle(playerId): pov =>
        (pov.game.forceDrawable && pov.game.hasClock && !pov.isMyTurn).so:
          players(!pov.color).isLongGone.flatMap:
            if _ then finisher.rageQuit(pov.game, None)
            else fuccess(List(Event.Reload))

    case RoundBus.AbortForce =>
      handle: game =>
        game.playable.so(finisher.abortForce(game))

    // checks if any player can safely (grace) be flagged
    case RoundBus.QuietFlagCheck =>
      handle: game =>
        game.outoftime(withGrace = true).so(finisher.outOfTime(game))

    // flags a specific player, possibly without grace if self
    case ClientFlag(color, from) =>
      handle: game =>
        (game.clockColor == color).so:
          val toSelf = from.has(game.player(color).id)
          game.outoftime(withGrace = !toSelf).so(finisher.outOfTime(game))

    // exceptionally we don't publish events
    // if the game is abandoned, then nobody is around to see it
    case Abandon =>
      proxy.withGame: game =>
        game.abandoned.so:
          if game.abortable then
            finisher.other(
              game,
              _.Aborted,
              None,
              None
            )
          else finisher.other(game, _.Resign, Some(!game.player.color))

    case RoundBus.Draw(playerId, draw) => handle(playerId)(drawer(_, draw))

    case DrawClaim(playerId) => handle(playerId)(drawer.claim)
    case Cheat(color) =>
      handle: game =>
        (game.playable && !game.sourceIs(_.Import)).so:
          finisher.other(game, _.Cheat, Some(!color))
    case TooManyPlies =>
      handle: game =>
        game.requiresPlyLimitDraw.so(drawer.force(game))

    case OptionalDraw =>
      proxy.withGame: game =>
        drawer
          .autoOptionalDraw(game)
          .map:
            _.foreach: pov =>
              this ! DrawClaim(pov.player.id)

    case RoundBus.Rematch(playerId, rematch) => handle(playerId)(rematcher(_, rematch))

    case RoundBus.Takeback(playerId, takeback) =>
      handle(playerId): pov =>
        takebacker(~takebackBoard)(pov, takeback).map: (events, board) =>
          takebackBoard = board.some
          this ! ReconcileAiTurn()
          events

    case lila.game.actorApi.NotifyRematch(_, newGame) =>
      handle(previous => fuccess(Rematcher.redirectEvents(previous, newGame)))

    case Moretime(playerId, duration, force) =>
      handle(playerId): pov =>
        moretimer(pov, duration, force).flatMapz: progress =>
          for _ <- proxy.save(progress)
          yield
            val game = progress.game
            lila.common.Bus.publishDyn(
              lila.game.actorApi.BoardMoretime(game),
              lila.game.actorApi.BoardMoretime.makeChan(game.id)
            )
            progress.events

    case SaveForecast(color, steps, expected, promise) =>
      proxy
        .withPov(color): pov =>
          forecastApi
            .saveInRound(pov, steps, expected)
            .addEffect: saved =>
              pov.player.userId.foreach: id =>
                lila.common.Bus.pub(
                  lila.core.socket
                    .SendTo(id, "forecastChanged", Json.obj("id" -> gameId.value, "version" -> saved.version))
                )
        .tap(promise.completeWith)
        .void

    case ForecastPlay(lastMove) =>
      handle: game =>
        forecastApi
          .nextMove(game, lastMove)
          .map: mOpt =>
            mOpt.foreach: move =>
              this ! HumanPlay(game.player.id, move, game.moveRevision, blur = false)
            Nil

    case LilaStop(promise) =>
      proxy
        .withGame: g =>
          g.playable.so:
            proxy.saveAndFlush:
              g.clock.fold(Progress(g)): clock =>
                g.withClock:
                  clock
                    .giveTime(g.turnColor, Centis(2000))
                    .giveTime(!g.turnColor, Centis(1000))
        .recoverDefault: e =>
          logger.warn(s"RoundAsyncActor LilaStop error: ${e.getMessage}")
        .tap(promise.completeWith)

    case WsBoot =>
      handle: game =>
        game.playable.so:
          messenger.volatile(
            game,
            "LiXiangQi has been updated! Sorry for the inconvenience.",
            notifyWatchers = false
          )
          val progress = moretimer.give(game, Color.all, 20.seconds, notifyWatchers = false)
          proxy.save(progress).inject(progress.events)

    case RoundBus.BotConnected(color, v) =>
      fuccess:
        players(color).setBotConnected(v)

    case NoStart(deadline) =>
      handle: game =>
        (game.firstMoveDeadlineMillis.contains(deadline) && deadline <= nowMillis)
          .so:
            if game.isSwiss then
              game.startClock.so: g =>
                proxy.save(g).inject(List(Event.Reload))
            else finisher.noStart(game)

    case StartClock =>
      handle: game =>
        game.startClock.so: g =>
          proxy.save(g).inject(List(Event.Reload))

    case FishnetStart =>
      proxy.withGame: g =>
        fuccess(aiTurns.observe(g, force = true))

    case ReconcileAiTurn(afterBot) =>
      proxy.withGame: g =>
        fuccess(aiTurns.observe(g, afterBot = afterBot))

    case AiMoveDue(key) =>
      proxy.withGame: g =>
        fuccess(aiTurns.due(g, key))

    case Tick =>
      proxy.withGameOptionSync { g =>
        aiTurns.tick(g)
        g.forceResignableNow.so(fuccess:
          Color.all.foreach: c =>
            if !players(c).isOnline && players(!c).isOnline then
              players(c).showMillisToGone.foreach {
                _.so: millis =>
                  val pov = g.pov(c)
                  if millis <= 0 then
                    notifyGone(pov, gone = true)
                    publishBoardBotGone(pov, 0L.some)
                  else if g.effectiveClockRemaining(c).exists(_.millis > millis + 3000)
                  then
                    notifyGoneIn(pov, millis)
                    publishBoardBotGone(pov, millis.some)
              })
      } | funit

    case Stop => for _ <- proxy.terminate() yield socketSend.exec(RP.Out.stop(roomId))

  private def getSocketStatus: Fu[SocketStatus] =
    for gone <- players.traverse(_.isLongGone)
    yield SocketStatus(
      version = version,
      whiteOnGame = players.white.isOnline,
      whiteIsGone = gone.white,
      blackOnGame = players.black.isOnline,
      blackIsGone = gone.black
    )

  private def recordLag(pov: Pov): Unit =
    if (pov.game.playedPlies.value & 30) == 10 then
      // Triggers every 32 moves starting on ply 10.
      // i.e. 10, 11, 42, 43, 74, 75, ...
      for
        user <- pov.player.userId
        clock <- pov.game.clock
        lag <- clock.lag(pov.color).lagMean
      do putUserLag(user, lag)

  private def notifyGone(pov: Pov, gone: Boolean): Unit =
    socketSend.exec(Protocol.Out.gone(pov.fullId, gone))

  private def notifyGoneIn(pov: Pov, millis: Long): Unit =
    socketSend.exec(Protocol.Out.goneIn(pov.fullId, millis))

  private def publishBoardBotGone(pov: Pov, millis: Option[Long]) =
    lila.common.Bus.publishDyn(
      lila.game.actorApi.BoardGone(pov, millis.map(m => (m.atLeast(0) / 1000).toInt)),
      lila.game.actorApi.BoardGone.makeChan(gameId)
    )

  private def handle(op: Game => Fu[Events]): Funit =
    proxy.withGame: g =>
      handleAndPublish(op(g))

  private def handleMove(playerId: GamePlayerId, reply: Option[Promise[Unit]])(op: Pov => Fu[Events]): Funit =
    val result = proxy.withPov(playerId):
      case None => fufail(ClientError("Unknown player"))
      case Some(pov) =>
        op(pov).map: events =>
          publish(events)
          // Deliver the terminal event even when the HTTP move itself was refused.
          if reply.isDefined && !events.exists(_.isInstanceOf[Event.Move]) then
            throw ClientError("Move was not played")
    reply.foreach(_.completeWith(result))
    result

  private def handle(playerId: GamePlayerId)(op: Pov => Fu[Events]): Funit =
    proxy.withPov(playerId):
      _.so: pov =>
        handleAndPublish(op(pov))

  private def handle(color: Color)(op: Pov => Fu[Events]): Funit =
    proxy.withPov(color): pov =>
      handleAndPublish(op(pov))

  private def handleAndPublish(events: Fu[Events]): Funit =
    events.dmap(publish).recover(errorHandler("handle"))

  private def handleAi(op: Pov => Fu[Events]): Funit =
    proxy.withGame:
      _.aiPov.so: p =>
        handleAndPublish(op(p))

  private def publish[A](events: Events): Unit =
    if events.nonEmpty then
      events.foreach: e =>
        version = version.map(_ + 1)
        socketSend.exec:
          Protocol.Out.tellVersion(roomId, version, e)
      if events.exists:
          case _: Event.Move | _: Event.CorrespondenceClock | Event.Reload => true
          case _ => false
      then
        proxy.withGameOptionSync: game =>
          if game.isCorrespondence && game.playable then RoundSocket.reloadPlaying(game)
      if events.exists:
          case e: Event.Move =>
            e.result.optionalEnd.ended && e.result.gameResult == lila.xiangqi.Xiangqi.Result.Draw
          case _ => false
      then this ! OptionalDraw

  private def errorHandler(name: String): PartialFunction[Throwable, Unit] =
    case e: BenignError =>
      logger.debug(s"Round client error $name: ${e.getMessage}")
      lila.mon.round.error.client.increment()
    case e: Exception =>
      logger.warn(s"$name: ${e.getMessage}")
      lila.mon.round.error.other.increment()

  def roomId = gameId.into(RoomId)

object RoundAsyncActor:

  case class SaveForecast(color: Color, steps: Forecast.Steps, expected: Long, promise: Promise[Forecast])
  case class HasUserId(userId: UserId, promise: Promise[Boolean])
  case class SetGameInfo(game: Game, goneWeights: ByColor[Float])
  case object Tick
  case class ReconcileAiTurn(afterBot: Boolean = false)
  case class AiMoveDue(key: lila.core.fishnet.AiTurnKey)
  case object Stop
  case object WsBoot
  case class LilaStop(promise: Promise[Unit])

  private val monitor =
    AsyncActor.Monitor(msg => logger.warn(s"round.asyncActor unhandled msg: $msg"))

  private[round] class Dependencies(
      val gameRepo: GameRepo,
      val messenger: Messenger,
      val takebacker: Takebacker,
      val moretimer: Moretimer,
      val finisher: Finisher,
      val rematcher: Rematcher,
      val player: MovePlayer,
      val drawer: Drawer,
      val forecastApi: ForecastApi,
      val simulApi: lila.core.data.CircularDep[lila.core.simul.SimulApi],
      val jsonView: JsonView
  )
