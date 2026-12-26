package lila.lobby

import play.api.libs.json.*
import scalalib.actor.SyncActor

import lila.common.Json.given
import lila.common.Bus
import lila.core.game.ChangeFeatured
import lila.core.pool.{ PoolConfigId, PoolMember, PoolFrom }
import lila.core.socket.{ protocol as P, * }
import lila.core.timeline.*

case class LobbyCounters(
    members: Int,
    rounds: Int,
    poolCounts: Map[String, Int],
    registered: Int,
    onlineIds: List[UserId]
):
  def anonymous = members - registered

object LobbyCounters:
  given Reads[LobbyCounters] = Json.reads[LobbyCounters]

case class CountPlaying(playerBoards: Set[GameId]) extends P.In

final class LobbySocket(
    biter: Biter,
    userApi: lila.core.user.UserApi,
    gameApi: lila.core.game.GameApi,
    socketKit: SocketKit,
    lobby: LobbySyncActor,
    relationApi: lila.core.relation.RelationApi,
    poolApi: lila.core.pool.PoolApi
)(using ec: Executor, scheduler: Scheduler)(using lila.core.config.RateLimit):

  import LobbySocket.*
  import Protocol.*
  type SocketController = PartialFunction[(String, JsObject), Unit]

  @volatile private var lastCounters = LobbyCounters(0, 0, Map.empty, 0, Nil)
  def counters = lastCounters

  /** Authoritative game count; websocket room populations also include finished-game spectators. */
  def playingRoundCount(count: Int): Unit = send.exec(s"lobby/playing-rounds ${count.max(0)}")

  def seeksChanged(): Unit = actor ! SeeksChanged

  private val actor: SyncActor = new SyncActor:

    private val members = new Members
    private val idleSris = collection.mutable.Set[SriStr]()
    private val hookSubscriberSris = collection.mutable.Set[SriStr]()
    private val removedHookIds = new collection.mutable.StringBuilder(1024)
    val process: SyncActor.Receive =

      case GetMember(sri, user, reply) =>
        members.getOrConnect(sri, user, reply): lookup =>
          idleSris -= sri.value
          hookSubscriberSris -= sri.value
          loadUser(lookup.user).onComplete(result => this ! Loaded(lookup, result))

      case Loaded(lookup, result) => members.complete(lookup, result)

      case GetSrisP(promise) =>
        promise.success(Sris(members.active.asMap().keySet.map(Sri(_)).toSet))
        lila.mon.lobby.socket.idle.update(idleSris.size)
        lila.mon.lobby.socket.hookSubscribers.update(hookSubscriberSris.size)

      case Cleanup =>
        val membersMap = members.active.asMap()
        idleSris.filterInPlace(membersMap.contains)
        hookSubscriberSris.filterInPlace(membersMap.contains)

      case LeaveBatch(sris) => sris.foreach(quit)
      case LeaveAll =>
        members.clear()
        idleSris.clear()
        hookSubscriberSris.clear()

      case ReloadTimelines(users) => send.exec(Out.tellLobbyUsers(users, makeMessage("reload_timeline")))

      case SetupBus.AddHook(hook) =>
        val owner = hook.sri.value
        if hookSubscriberSris(owner) && !idleSris(owner) then
          members.active
            .getIfPresent(owner)
            .filter(_.userId == hook.userId)
            .foreach: member =>
              send.exec(P.Out.tellSri(hook.sri, makeMessage("had", hook.renderFor(member))))
        send.exec(
          P.Out.tellSris(
            hookSubscriberSris
              .diff(idleSris)
              .withFilter { sri =>
                sri != owner && members.active.getIfPresent(sri).exists { biter.showHookTo(hook, _) }
              }
              .map { Sri(_) },
            makeMessage("had", hook.render)
          )
        )

      case RemoveHook(hookId) =>
        removedHookIds.append(hookId)

      case SendHookRemovals =>
        if removedHookIds.nonEmpty then
          tellActiveHookSubscribers(makeMessage("hrm", removedHookIds.toString))
          removedHookIds.clear()
        scheduler.scheduleOnce(1249.millis)(this ! SendHookRemovals)

      case JoinHook(sri, hook, game, creatorColor) =>
        lila.mon.lobby.hook.join.increment()
        redirect(hook.sri, game.pov(creatorColor))
        redirect(sri, game.pov(!creatorColor))

      case JoinSeek(userId, seek, game, creatorColor) =>
        lila.mon.lobby.seek.join.increment()
        send.exec(Out.tellLobbyUsers(List(seek.user.id), gameStartRedirect(game.pov(creatorColor))))
        send.exec(Out.tellLobbyUsers(List(userId), gameStartRedirect(game.pov(!creatorColor))))

      case lila.core.pool.Pairings(pairings) => send.exec(Out.pairings(pairings))

      case HookIds(ids) => tellActiveHookSubscribers(makeMessage("hli", ids.mkString("")))

      case SetupBus.AddSeek(seek) =>
        tellActive(makeMessage("reload_seeks"))

      case SeeksChanged =>
        tellActive(makeMessage("reload_seeks"))

      case ChangeFeatured(msg) => tellActive(msg)

      case SetIdle(sri, true) => idleSris += sri.value
      case SetIdle(sri, false) => idleSris -= sri.value

      case HookSub(member, false) => hookSubscriberSris -= member.sri.value
      case AllHooksFor(member, hooks) =>
        if members.active.getIfPresent(member.sri.value).exists(_ eq member) then
          send.exec(P.Out.tellSri(member.sri, makeMessage("hooks", hooks.map(_.renderFor(member)))))
          hookSubscriberSris += member.sri.value

    Bus.subscribeActor[ReloadTimelines](this)
    Bus.subscribeActor[ChangeFeatured](this)
    Bus.subscribeActor[lila.core.pool.Pairings](this)
    scheduler.scheduleOnce(7.seconds)(this ! SendHookRemovals)
    scheduler.scheduleWithFixedDelay(31.seconds, 31.seconds)(() => this ! Cleanup)

    private def tellActive(msg: JsObject): Unit = send.exec(Out.tellLobbyActive(msg))

    private def tellActiveHookSubscribers(msg: JsObject): Unit =
      send.exec(P.Out.tellSris(hookSubscriberSris.diff(idleSris).map { Sri(_) }, msg))

    import lila.common.Json.given
    private def redirect(sri: Sri, pov: Pov): Unit =
      if members.canRedirect(sri, pov.player.userId) then
        send.exec(P.Out.tellSri(sri, gameStartRedirect(pov)))

    private def gameStartRedirect(pov: Pov) = makeMessage(
      "redirect",
      Json
        .obj(
          "id" -> pov.fullId,
          "url" -> s"/${pov.fullId}"
        )
        .add("cookie" -> gameApi.anonCookieJson(pov))
    )

    private def quit(sri: Sri): Unit =
      members.leave(sri)
      idleSris -= sri.value
      hookSubscriberSris -= sri.value

  end actor

  // solve circular reference
  lobby ! LobbySyncActor.SetSocket(actor)

  private val poolLimitPerSri = lila.memo.RateLimit[SriStr](
    credits = 14,
    duration = 30.seconds,
    key = "lobby.hook_pool.member"
  )

  private def HookPoolLimit(member: Member, cost: Int, msg: => String) =
    poolLimitPerSri.zero[Unit](k = member.sri.value, cost = cost, msg = msg)

  private[lobby] def controller(member: Member): SocketController =
    case ("join", o) if !member.bot =>
      HookPoolLimit(
        member,
        cost = if member.isAuth then 4 else 5,
        msg = s"join $o ${member.userId | "anon"}"
      ):
        o.str("d").foreach { id =>
          lobby ! BiteHook(id, member.sri, member.user)
        }
    case ("cancel", _) =>
      HookPoolLimit(member, cost = 1, msg = "cancel"):
        lobby ! CancelHook(member.sri, member.userId)
    case ("joinSeek", o) if !member.bot =>
      HookPoolLimit(member, cost = 5, msg = s"joinSeek $o"):
        for
          id <- o.str("d")
          user <- member.user
        do lobby ! BiteSeek(id, user)
    case ("cancelSeek", o) =>
      HookPoolLimit(member, cost = 1, msg = s"cancelSeek $o"):
        for
          id <- o.str("d")
          user <- member.user
        do lobby ! CancelSeek(id, user)
    case ("idle", o) => actor ! SetIdle(member.sri, ~(o.boolean("d")))
    // entering a pool
    case ("poolIn", _) if member.bot =>
      logger.warn(s"Bot ${member.user.so(_.username.value)} can't enter a pool")
    case ("poolIn", o) =>
      HookPoolLimit(member, cost = 1, msg = s"poolIn $o"):
        for
          user <- member.user
          d <- o.obj("d")
          id <- d.str("id")
          track <- poolApi.poolRankTracks.get(PoolConfigId(id))
          blocking = d.get[UserId]("blocking")
        yield
          lobby ! CancelHook(member.sri, member.userId) // in case there's one...
          poolApi.join(
            PoolConfigId(id),
            PoolMember(
              userId = user.id,
              sri = member.sri,
              from = PoolFrom.Socket,
              rank = user.rankFor(track),
              lame = user.lame,
              blocking = user.blocking.map(_ ++ blocking),
              traffic = d
                .str("attempt")
                .filter(lila.core.traffic.TrafficEvent.validAttempt)
                .map(lila.core.traffic.TrafficSearch(_, nowInstant))
            )
          )
    // leaving a pool
    case ("poolOut", o) =>
      HookPoolLimit(member, cost = 1, msg = s"poolOut $o"):
        for
          id <- o.str("d")
          user <- member.user
        do poolApi.leave(PoolConfigId(id), user.id)
    // entering the hooks view
    case ("hookIn", _) =>
      HookPoolLimit(member, cost = 2, msg = "hookIn"):
        lobby ! HookSub(member, value = true)
    // leaving the hooks view
    case ("hookOut", _) => actor ! HookSub(member, value = false)
  private def getOrConnect(sri: Sri, userOpt: Option[UserId]): Fu[Option[Member]] =
    actor.ask[Option[Member]](GetMember(sri, userOpt, _))

  private def loadUser(id: UserId): Fu[Option[LobbyUser]] =
    userApi
      .withPerfs(id)
      .flatMap: found =>
        found
          .filter(_.enabled.yes)
          .traverse: user =>
            socketKit.baseHandler(P.In.ConnectUser(user.id))
            relationApi
              .fetchBlocking(user.id)
              .map: blocks =>
                LobbyUser.make(user, lila.core.pool.Blocking(blocks))

  private val handler: SocketHandler =

    case P.In.ConnectSris(cons) => cons.foreach(getOrConnect)

    case P.In.DisconnectSris(sris) => actor ! LeaveBatch(sris)

    case P.In.TellSri(sri, user, tpe, msg) if messagesHandled(tpe) =>
      getOrConnect(sri, user).foreach: found =>
        found.foreach: member =>
          controller(member).applyOrElse(
            tpe -> msg,
            { case _ =>
              logger.warn(s"Can't handle $tpe")
            }: SocketController
          )

    case In.Counters(snapshot) => lastCounters = snapshot
    case request: CountPlaying => Bus.pub(request)

    case P.In.WsBoot =>
      logger.warn("Remote socket boot")
      lastCounters = LobbyCounters(0, 0, Map.empty, 0, Nil)
      lobby ! LeaveAll
      actor ! LeaveAll

  private val messagesHandled: Set[String] =
    Set("join", "cancel", "joinSeek", "cancelSeek", "idle", "poolIn", "poolOut", "hookIn", "hookOut")

  socketKit.subscribe("lobby-in", In.reader)(handler.orElse(socketKit.baseHandler))

  private val send = socketKit.send("lobby-out")

private object LobbySocket:

  type SriStr = String

  case class Member(sri: Sri, user: Option[LobbyUser]):
    def bot = user.exists(_.bot)
    def userId = user.map(_.id)
    def isAuth = userId.isDefined

  object Protocol:
    object In:
      case class Counters(snapshot: LobbyCounters) extends P.In
      val reader: P.In.Reader =
        case P.RawMsg("lobby/count-playing", raw) =>
          Some(CountPlaying(P.In.commas(raw.args).iterator.map(GameId.apply).toSet))
        case P.RawMsg("counters", raw) =>
          Json.parse(raw.args).asOpt[LobbyCounters].map(Counters.apply)
    object Out:
      def pairings(pairings: List[lila.core.pool.Pairing]) =
        val redirs = for
          pairing <- pairings
          (sri, fullId) <- pairing.players.toList
          if Sri.parse(sri.value).isDefined
        yield s"$sri:$fullId"
        s"lobby/pairings ${P.Out.commas(redirs)}"
      def tellLobby(payload: JsObject) = s"tell/lobby ${Json.stringify(payload)}"
      def tellLobbyActive(payload: JsObject) = s"tell/lobby/active ${Json.stringify(payload)}"
      def tellLobbyUsers(userIds: Iterable[UserId], payload: JsObject) =
        s"tell/lobby/users ${P.Out.commas(userIds)} ${Json.stringify(payload)}"

  case object Cleanup
  type Reply = Promise[Option[Member]]
  case class GetMember(sri: Sri, user: Option[UserId], reply: Reply)
  case class Lookup(sri: Sri, user: UserId, reply: Reply)
  case class Loaded(lookup: Lookup, result: scala.util.Try[Option[LobbyUser]])

  // Actor-confined. A delayed account lookup must not restore a disconnected member.
  final class Members(using Executor):
    val active = lila.memo.CacheApi.scaffeine.expireAfterWrite(1.hour).build[SriStr, Member]()
    private val pending = collection.mutable.Map.empty[Sri, Lookup]

    // Hook creation can precede the gateway's first membership batch. Never route a
    // delayed pairing to a different known account, a guest replacement or a stream key.
    def canRedirect(sri: Sri, user: Option[UserId]): Boolean =
      Sri.parse(sri.value).isDefined &&
        pending.get(sri).forall(lookup => user.contains(lookup.user)) &&
        active.getIfPresent(sri.value).forall(_.userId == user)

    def getOrConnect(sri: Sri, user: Option[UserId], reply: Reply)(load: Lookup => Unit): Unit =
      pending.get(sri) match
        case Some(lookup) =>
          if user.contains(lookup.user) then reply.completeWith(lookup.reply.future)
          else reply.success(None)
        case None =>
          (active.getIfPresent(sri.value), user) match
            case (Some(member), _) if member.userId == user => reply.success(Some(member))
            case (Some(member), _) if member.isAuth => reply.success(None)
            case (_, None) =>
              val guest = Member(sri, None)
              active.put(sri.value, guest)
              reply.success(Some(guest))
            case (_, Some(id)) =>
              active.invalidate(sri.value)
              val lookup = Lookup(sri, id, reply)
              pending.put(sri, lookup)
              load(lookup)

    def complete(lookup: Lookup, result: scala.util.Try[Option[LobbyUser]]): Unit =
      if pending.get(lookup.sri).contains(lookup) then
        pending.remove(lookup.sri)
        lookup.reply.complete(result.map: found =>
          found
            .filter(_.id == lookup.user)
            .map: user =>
              val member = Member(lookup.sri, Some(user))
              active.put(lookup.sri.value, member)
              member)

    def leave(sri: Sri): Unit =
      pending.remove(sri).foreach(_.reply.success(None))
      active.invalidate(sri.value)

    def clear(): Unit =
      pending.values.foreach(_.reply.success(None))
      pending.clear()
      active.invalidateAll()

  object SendHookRemovals
  case class SetIdle(sri: Sri, value: Boolean)
