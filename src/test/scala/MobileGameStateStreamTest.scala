package lila.bot

import java.util.concurrent.atomic.{ AtomicInteger, AtomicReference }
import scala.concurrent.{ Await, Promise }
import org.apache.pekko.actor.ActorSystem
import org.apache.pekko.stream.Materializer
import org.apache.pekko.stream.scaladsl.Sink
import chess.{ ByColor, Color, Rated }
import play.api.libs.json.Json
import scalalib.net.UserAgent

import lila.common.Bus
import lila.core.LightUser
import lila.core.game.{ Game, Player, WithInitialFen }
import lila.core.id.{ GameId, GamePlayerId }
import lila.game.actorApi.{ BoardGone, MoveGameEvent }
import lila.xiangqi.{ Xiangqi, XiangqiRules }

class MobileGameStateStreamTest extends munit.FunSuite:
  test("a move racing initial subscription is delivered and two mobile streams for one seat remain open"):
    given system: ActorSystem = ActorSystem("mobile-seat-stream")
    given Executor = system.dispatcher
    given Materializer = Materializer(system)
    given UserAgent = UserAgent("LiXiangQi-Mobile/0.1")
    val light = java.lang.reflect.Proxy
      .newProxyInstance(
        classOf[lila.core.user.LightUserApi].getClassLoader,
        Array(classOf[lila.core.user.LightUserApi]),
        (_, method, _) =>
          if method.getName == "sync" then LightUser.GetterSync(_ => None)
          else throw UnsupportedOperationException(method.getName)
      )
      .asInstanceOf[lila.core.user.LightUserApi]
    // Guest streams use the supplied in-memory game and never perform a user lookup,
    // allocate a rematch ID, or read from the game repository.
    val view = BotJsonView(light, null, lila.game.Rematches(null))
    val streams = GameStateStream(null, view)
    val initial = lila.core.game
      .newGame(
        xiangqi = Xiangqi.Game.initial,
        players = ByColor(
          Player(GamePlayerId("red1"), Color.White, None),
          Player(GamePlayerId("blk1"), Color.Black, None)
        ),
        rated = Rated.No,
        source = lila.core.game.Source.Lobby,
        pgnImport = None
      )
      .withId(GameId("seat0001"))
      .start
    val latest = AtomicReference(initial)
    val readStarted = Promise[Unit]()
    val allowFirstRead = Promise[Game]()
    def play(g: Game, uci: String) =
      val move = XiangqiRules.move(g.xiangqi, Xiangqi.Uci.unsafe(uci)).fold(fail(_), identity)
      val game = g.copy(xiangqi = g.xiangqi.applyMove(move).fold(fail(_), identity))
      latest.set(game)
      Bus.publishDyn(
        MoveGameEvent(game, game.position.fen, Xiangqi.Uci.unsafe(uci)),
        MoveGameEvent.makeChan(g.id)
      )
      game
    val reads = AtomicInteger()
    def read() =
      reads.incrementAndGet()
      if readStarted.trySuccess(()) then allowFirstRead.future else fuccess(latest.get())
    def open() = streams
      .mobile(WithInitialFen(initial, None), Color.White, None, _ => fuccess(Json.obj()), read)
      .runWith(Sink.queue())
    val one = open()
    try
      Await.result(readStarted.future, 5.seconds)
      Bus.publishDyn(BoardGone(initial.pov(Color.Black), Some(3)), BoardGone.makeChan(initial.id))
      val first = play(initial, "a4a5")
      (1 to 8).foreach(_ =>
        Bus.publishDyn(
          MoveGameEvent(first, first.position.fen, Xiangqi.Uci.unsafe("a4a5")),
          MoveGameEvent.makeChan(first.id)
        )
      )
      // Identify is processed by this actor after all notifications submitted above.
      Await.result(system.actorSelection("/user/GameStateStream:seat0001:*").resolveOne(5.seconds), 5.seconds)
      allowFirstRead.success(initial)
      assertEquals(
        Await.result(one.pull(), 5.seconds).flatten.map(o => (o \ "type").as[String]),
        Some("gameFull")
      )
      assertEquals(
        Await.result(one.pull(), 5.seconds).flatten.map(o => (o \ "type").as[String]),
        Some("opponentGone")
      )
      assertEquals(
        Await.result(one.pull(), 5.seconds).flatten.map(o => (o \ "moves").as[String]),
        Some("a4a5")
      )
      assertEquals(reads.get(), 2)
      val two = open()
      try
        assertEquals(
          Await.result(two.pull(), 5.seconds).flatten.map(o => (o \ "state" \ "moves").as[String]),
          Some("a4a5")
        )
        play(first, "a7a6")
        for q <- List(one, two) do
          assertEquals(
            Await.result(q.pull(), 5.seconds).flatten.map(o => (o \ "moves").as[String]),
            Some("a4a5 a7a6")
          )
      finally two.cancel()
    finally
      one.cancel()
      Await.result(system.terminate(), 10.seconds)
