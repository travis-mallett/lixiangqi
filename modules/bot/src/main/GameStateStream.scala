package lila.bot

import java.util.concurrent.atomic.AtomicBoolean
import org.apache.pekko.actor.*
import org.apache.pekko.stream.OverflowStrategy
import org.apache.pekko.stream.scaladsl.*
import play.api.libs.json.*
import scalalib.ThreadLocalRandom
import scalalib.net.UserAgent

import lila.chat.{ Chat, UserLine }
import lila.common.Bus
import lila.common.actorBus.*
import lila.core.game.{ AbortedBy, FinishGame, WithInitialFen }
import lila.core.round.{ Tell, RoundBus }
import lila.core.user.KidMode
import lila.game.actorApi.{
  BoardDrawOffer,
  BoardGone,
  BoardTakeback,
  BoardTakebackOffer,
  BoardMoretime,
  BoardBerserk,
  MoveGameEvent
}
import lila.bot.OnlineApiUsers.*

final class GameStateStream(
    onlineApiUsers: OnlineApiUsers,
    jsonView: BotJsonView
)(using system: ActorSystem)(using Executor):

  import GameStateStream.*

  val clocklessPlayers = new lila.common.LilaStream.Subscribers[GameId]

  def apply(init: WithInitialFen, as: Color)(using
      ua: UserAgent,
      me: Me
  ): Source[Option[JsObject], ?] =
    open(init, as, User(me.value.id.some, me.isBot, me.kid), _ => fuccess(Json.obj()), None)

  def mobile(
      init: WithInitialFen,
      as: Color,
      me: Option[Me],
      extra: Game => Fu[JsObject],
      current: () => Fu[Game]
  )(using
      UserAgent
  ): Source[Option[JsObject], ?] =
    open(init, as, User(me.map(_.value.id), false, me.fold(KidMode.Yes)(_.kid)), extra, Some(current))

  private def open(
      init: WithInitialFen,
      as: Color,
      user: User,
      extra: Game => Fu[JsObject],
      current: Option[() => Fu[Game]]
  )(using ua: UserAgent): Source[Option[JsObject], ?] =

    // terminate previous one if any
    if current.isEmpty then Bus.publishDyn(PoisonPill, uniqChan(init.game.pov(as)))

    // A native player can reconnect and rebuild from a new full snapshot. Silently dropping
    // the bootstrap frame leaves the remaining deltas unusable on a slow connection.
    val overflow = if current.isDefined then OverflowStrategy.fail else OverflowStrategy.dropHead
    val source = Source
      .queue[Option[JsObject]](32, overflow)
      .mapMaterializedValue: queue =>
        val actor = system.actorOf(
          Props(mkActor(init, as, user, extra, current, queue)),
          name = s"GameStateStream:${init.game.id}:${ThreadLocalRandom.nextString(8)}"
        )
        queue
          .watchCompletion()
          .addEffectAnyway:
            actor ! PoisonPill
    if !init.game.hasClock && init.game.playable then clocklessPlayers.track(init.game.id, source)
    else source

  private def uniqChan(pov: Pov)(using ua: UserAgent) =
    s"gameStreamFor:${pov.fullId}:$ua"

  private def mkActor(
      init: WithInitialFen,
      as: Color,
      user: User,
      extra: Game => Fu[JsObject],
      current: Option[() => Fu[Game]],
      queue: SourceQueueWithComplete[Option[JsObject]]
  )(using UserAgent): Actor = new:

    import init.game.id

    var gameOver = false
    private var stateQueue: Funit = funit
    private val mobileReadQueued = AtomicBoolean(false)

    private val classifiers = List(
      MoveGameEvent.makeChan(id),
      BoardDrawOffer.makeChan(id),
      BoardTakeback.makeChan(id),
      BoardTakebackOffer.makeChan(id),
      BoardMoretime.makeChan(id),
      BoardBerserk.makeChan(id),
      BoardGone.makeChan(id)
    ) ::: current.isEmpty.option(uniqChan(init.game.pov(as))).toList :::
      user.kid.no.option(Chat.chanOf(id.into(ChatId))).toList :::
      user.isBot.option(Chat.chanOf(ChatId(s"$id/w"))).toList

    override def preStart(): Unit =
      super.preStart()
      Bus.subscribeActorRef[lila.core.game.FinishGame](self)
      Bus.subscribeActorRef[lila.core.game.AbortedBy](self)
      Bus.subscribeActorRefDyn(self, classifiers)
      // Subscribe before obtaining the first mobile snapshot. Event-triggered reads
      // use the live proxy too, so older queued events cannot regress that snapshot.
      stateQueue = current
        .fold(fuccess(init.game))(_())
        .flatMap { first =>
          jsonView.gameFull(WithInitialFen(first, init.fen)).zip(extra(first)).map { (json, additions) =>
            // prepend the full game JSON at the start of the stream
            queue.offer(
              (json ++ Json.obj(
                "playerColor" -> (if as.white then "red" else "black"),
                "state" -> (json.value("state").as[JsObject] ++ additions)
              )).some
            )
            // close stream if game is over
            if first.finishedOrAborted then onGameOver(none)
            else self ! SetOnline
          }
        }
        .recover:
          case _ => self ! PoisonPill
      lila.mon.bot.gameStream("start").increment()
      Bus.pub(Tell(init.game.id, RoundBus.BotConnected(as, v = true)))

    override def postStop(): Unit =
      super.postStop()
      classifiers.foreach(Bus.unsubscribeActorRefDyn(self, _))
      Bus.unsubscribeActorRef[lila.core.game.FinishGame](self)
      Bus.unsubscribeActorRef[lila.core.game.AbortedBy](self)
      // hang around if game is over
      // so the opponent has a chance to rematch
      context.system.scheduler.scheduleOnce(if gameOver then 10.second else 1.second):
        Bus.pub(Tell(init.game.id, RoundBus.BotConnected(as, v = false)))
      queue.complete()
      lila.mon.bot.gameStream("stop").increment()

    def receive =
      case MoveGameEvent(g, _, _) if g.id == id && !g.finished => pushState(g)
      case lila.chat.ChatLine(chatId, UserLine(username, text, false, false), _) =>
        pushChatLine(username, text, chatId.value.lengthIs == GameId.size)
      case FinishGame(g, _) if g.id == id => onGameOver(g.some)
      case AbortedBy(pov) if pov.gameId == id => onGameOver(pov.game.some)
      case BoardDrawOffer(g) if g.id == id => pushState(g)
      case BoardTakebackOffer(g) if g.id == id => pushState(g)
      case BoardTakeback(g) if g.id == id => pushState(g)
      case BoardMoretime(g) if g.id == id => pushState(g)
      case BoardBerserk(g) if g.id == id => pushState(g)
      case BoardGone(pov, seconds) if pov.gameId == id && pov.color != as => opponentGone(seconds)
      case GameEnded =>
        gameOver = true
        context.stop(self)
      case SetOnline =>
        user.id.foreach(onlineApiUsers.setOnline)
        context.system.scheduler.scheduleOnce(7.second, self, CheckOnline)
      case CheckOnline =>
        queue.offer(None) // prevents the client and intermediate proxies from closing the idle stream
        Bus.pub(Tell(id, RoundBus.QuietFlagCheck))
        self ! SetOnline

    def pushState(g: Game): Funit =
      // Mobile notifications invalidate a snapshot, so a pending read covers every event
      // before it starts. Bot API consumers still receive each event's supplied game.
      if current.isEmpty || mobileReadQueued.compareAndSet(false, true) then
        stateQueue = stateQueue.flatMap: _ =>
          mobileReadQueued.set(false)
          current
            .fold(fuccess(g))(_())
            .flatMap { latest =>
              jsonView.gameState(WithInitialFen(latest, init.fen)).zip(extra(latest))
            }
            .map((state, additions) => (state ++ additions).some)
            .flatMap(queue.offer)
            .void
            .recover:
              case _ => self ! PoisonPill
      stateQueue

    def pushNotice(json: JsObject): Unit =
      stateQueue = stateQueue
        .flatMap(_ => queue.offer(json.some))
        .void
        .recover:
          case _ => self ! PoisonPill

    def pushChatLine(username: UserName, text: String, player: Boolean) =
      pushNotice(jsonView.chatLine(username, text, player))

    def opponentGone(claimInSeconds: Option[Int]) =
      pushNotice(claimInSeconds.fold(jsonView.opponentGoneIsBack)(jsonView.opponentGoneClaimIn))

    def onGameOver(g: Option[Game]) =
      for _ <- g.so(pushState) do self ! GameEnded

private object GameStateStream:

  private case object GameEnded

  private case class User(id: Option[UserId], isBot: Boolean, kid: KidMode)
