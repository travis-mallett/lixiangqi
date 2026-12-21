package lila.lobby

import scalalib.actor.{ AsyncActorSequencer, SyncActor }

import lila.common.Bus
import lila.core.pool.HookThieve
import lila.core.socket.{ Sri, Sris }
import lila.mon.extensions.*

final private class LobbySyncActor(
    seekApi: SeekApi,
    biter: Biter,
    gameApi: lila.core.game.GameApi,
    hasCurrentPlayban: lila.core.playban.HasCurrentPlayban,
    poolApi: lila.core.pool.PoolApi,
    onStart: lila.core.game.OnStart
)(using Executor, Scheduler)
    extends SyncActor:

  import LobbySyncActor.*

  private val hookRepo = new HookRepo
  private val hookRequests = new HookRequests
  private val seekQueue = AsyncActorSequencer(
    maxSize = Max(64),
    timeout = 10.seconds,
    name = "lobbySeek",
    lila.mon.asyncActorMonitor.full
  )

  private var remoteDisconnectAllAt = nowInstant

  private var socket: SyncActor = new SyncActor:
    val process = { case msg =>
      println(s"stub trouper received: $msg")
    }

  val process: SyncActor.Receive =

    // solve circular reference
    case SetSocket(actor) => socket = actor

    case SetupBus.AddHook(hook) if !hookRequests.accepts(hook) => ()

    case SetupBus.CancelRatedHook(sri, user, request) =>
      hookRequests.cancel(sri, user, request)
      hookRepo
        .bySri(sri)
        .filter(h => h.userId.contains(user) && h.requestId.contains(request))
        .foreach(remove)

    case SetupBus.AddHook(hook) if hookRepo.bySri(hook.sri).exists(_.userId != hook.userId) => ()

    case msg @ SetupBus.AddHook(hook) =>
      lila.mon.lobby.hook.create.increment()
      hook.trafficEvent("accepted", "queued")
      hookRepo.bySri(hook.sri).foreach(remove)
      hook.sid.so: sid =>
        hookRepo.bySid(sid).foreach(remove)
      findCompatible(hook) match
        case Some(h) =>
          biteHook(h.id, hook.sri, hook.user, Some(hook))
          publishRemoveHook(hook)
        case None =>
          hookRepo.save(msg.hook)
          socket ! msg

    case msg @ SetupBus.AddSeek(seek) =>
      lila.mon.lobby.seek.create.increment()
      seekQueue:
        seekApi
          .findAutomaticMatch(seek)
          .logFailure(logger, _ => "Could not check existing correspondence opponents")
          .recover { case _ => None }
          .flatMap:
            case Some(s) =>
              joinSeek(s.id, seek.user).flatMap:
                case true => funit
                case false => saveSeek(msg)
            case None => saveSeek(msg)

    case CancelHook(sri, user) =>
      hookRepo
        .bySri(sri)
        .filter(_.userId == user)
        .foreach: hook =>
          hook.trafficEvent("left", "cancelled")
          remove(hook)

    case CancelSeek(seekId, user) =>
      seekQueue:
        seekApi.removeBy(seekId, user.id).map(_ => socket ! SeeksChanged)

    case BiteHook(hookId, sri, user) =>
      NoPlayban(user):
        biteHook(hookId, sri, user)

    case BiteSeek(seekId, user) =>
      seekQueue:
        joinSeek(seekId, user)

    case msg @ JoinHook(_, hook, game, _) =>
      onStart.exec(game.id)
      socket ! msg
      remove(hook)

    case msg @ JoinSeek(_, _, game, _) =>
      onStart.exec(game.id)
      socket ! msg
      socket ! SeeksChanged

    case LeaveAll => remoteDisconnectAllAt = nowInstant

    case Tick(promise) =>
      hookRepo.truncateIfNeeded()
      socket
        .ask[Sris](GetSrisP.apply)
        .chronometer
        .logIfSlow(100, logger): r =>
          s"GetSris size=${r.sris.size}"
        .mon(lila.mon.lobby.socket.getSris)
        .result
        .logFailure(logger, err => s"broom cannot get sris from socket: $err")
        .foreach { this ! WithPromise(_, promise) }

    case WithPromise(Sris(sris), promise) =>
      poolApi.setOnlineSris(Sris(sris))
      val fewSecondsAgo = nowInstant.minusSeconds(5)
      if remoteDisconnectAllAt.isBefore(fewSecondsAgo)
      then
        this ! RemoveHooks:
          hookRepo
            .notInSris(sris)
            .filter: h =>
              !h.boardApi && h.createdAt.isBefore(fewSecondsAgo)
            .toSet ++ hookRepo.hooksToCleanup

      lila.mon.lobby.socket.member.update(sris.size)
      lila.mon.lobby.hook.size.record(hookRepo.size)
      lila.mon.actor.queueSize("lobby").update(queueSize)
      promise.success(())

    case RemoveHooks(hooks) =>
      hooks.foreach: hook =>
        hook.trafficEvent("left", "disconnected")
        remove(hook)

    case Resync => socket ! HookIds(hookRepo.ids)

    case HookSub(member, true) =>
      socket ! AllHooksFor(member, hookRepo.filter { biter.showHookTo(_, member) }.toSeq)

    case HookThieve.HookBus.GetCandidates(clock, limit, track, promise) =>
      // Share the same opponents with native pool clients, without taking casual offers into rated games.
      promise.success(
        HookThieve.PoolHooks(
          hookRepo
            .filter(h =>
              track.isDefined && h.clock == clock && h.moveTimeLimit == limit && h.rankTrack == track &&
                h.gameVariant == track
                  .fold(lila.xiangqi.GameVariant.Xiangqi)(lila.core.rank.RankTrackId.variant) &&
                h.color == TriColor.Random && h.user.exists(u => !u.bot)
            )
            .map(h =>
              HookThieve.PoolHook(
                h.id,
                lila.core.pool.PoolMember(
                  userId = h.user.get.id,
                  sri = h.sri,
                  from = lila.core.pool.PoolFrom.Hook,
                  rank = h.user.get.rankFor(track),
                  lame = h.lame,
                  blocking = h.user.get.blocking,
                  traffic = h.traffic
                )
              )
            )
            .toVector
        )
      )

    case HookThieve.HookBus.StolenHookIds(ids) =>
      hookRepo.byIds(ids.toSet).foreach(remove)

  private def NoPlayban(user: Option[LobbyUser])(f: => Unit): Unit =
    user
      .so(u => hasCurrentPlayban(u.id))
      .foreach:
        if _ then () else f

  private def saveSeek(msg: SetupBus.AddSeek): Funit =
    seekApi.insert(msg.seek).map(_ => socket ! msg)

  private def joinSeek(seekId: String, user: LobbyUser): Fu[Boolean] =
    hasCurrentPlayban(user.id)
      .zip(gameApi.nbPlaying(user.id))
      .flatMap:
        case (false, count) if lila.core.game.maxPlaying > count =>
          seekApi
            .find(seekId)
            .flatMap:
              case Some(seek) if biter.canJoin(seek, user) =>
                lila.mon.lobby.seek.join.increment()
                biter(seek, user).flatMap: joined =>
                  seekApi
                    .archive(seek, joined.game.id)
                    .logFailure(logger, _ => s"Could not archive joined seek ${seek.id}")
                    .andThen { case _ => this ! joined }
                    .inject(true)
              case _ => fuccess(false)
        case _ => fuccess(false)

  private def biteHook(hookId: String, sri: Sri, user: Option[LobbyUser], joining: Option[Hook] = None) =
    hookRepo.byId(hookId).filter(h => h.sri != sri && biter.canJoin(h, user)).foreach { hook =>
      val joiner = joining.orElse(hookRepo.bySri(sri))
      remove(hook)
      hookRepo.bySri(sri).filter(_.userId == user.map(_.id)).foreach(remove)
      biter(hook, sri, user).foreach: result =>
        hook.trafficEvent("paired", "paired", Some(result.game.id))
        joiner.foreach(_.trafficEvent("paired", "paired", Some(result.game.id)))
        this ! result
    }

  private def findCompatible(hook: Hook): Option[Hook] =
    hookRepo.filter(_.compatibleWith(hook)).find { existing =>
      biter.canJoin(existing, hook.user) &&
      !(existing.user, hook.user).tupled
        .so: (u1, u2) =>
          recentlyAbortedUserIdPairs.exists(u1.id, u2.id)
    }

  def registerAbortedGame(g: Game) = recentlyAbortedUserIdPairs.register(g)

  private object recentlyAbortedUserIdPairs:
    private val cache = scalalib.cache.ExpireSetMemo[String](1.hour)
    private def makeKey(u1: UserId, u2: UserId) = String:
      if u1.value < u2.value then s"$u1/$u2" else s"$u2/$u1"

    def register(g: Game) =
      for
        w <- g.whitePlayer.userId
        b <- g.blackPlayer.userId
        if g.sourceIs(_.Lobby)
      do cache.put(makeKey(w, b))
    def exists(u1: UserId, u2: UserId) = cache.get(makeKey(u1, u2))

  private def remove(hook: Hook) =
    if hookRepo.exists(hook) then
      hookRepo.remove(hook)
      socket ! RemoveHook(hook.id)
      publishRemoveHook(hook)

  private def publishRemoveHook(hook: Hook): Unit =
    Bus.publishDyn(RemoveHook(hook.id), s"hookRemove:${hook.id}")

private object LobbySyncActor:

  case class SetSocket(actor: SyncActor)

  private case class Tick(promise: Promise[Unit])

  private case class WithPromise[A](value: A, promise: Promise[Unit])

  def start(
      broomPeriod: FiniteDuration,
      resyncIdsPeriod: FiniteDuration
  )(makeActor: () => LobbySyncActor)(using ec: Executor, scheduler: Scheduler) =
    val actor = makeActor()
    Bus.subscribeActor[HookThieve.HookBus](actor)
    Bus.subscribeActor[SetupBus](actor)
    scheduler.scheduleWithFixedDelay(15.seconds, resyncIdsPeriod)(() => actor ! Resync)
    lila.common.LilaScheduler(
      "LobbySyncActor",
      _.Every(broomPeriod),
      _.AtMost(10.seconds),
      _.Delay(7.seconds)
    ):
      actor.ask[Unit](Tick.apply)
    actor
