package lila.round

import java.util.concurrent.atomic.AtomicReference
import scala.concurrent.{ Await, Promise }
import org.apache.pekko.actor.ActorSystem
import org.apache.pekko.stream.Materializer
import org.apache.pekko.stream.scaladsl.Sink
import chess.{ ByColor, Clock, Color, Rated, Status }
import play.api.libs.json.{ JsObject, Json }
import lila.common.Bus
import lila.core.game.{ FinishGame, Game, Player }
import lila.core.id.{ GameId, GamePlayerId }
import lila.game.actorApi.{ BoardTakeback, MoveGameEvent }
import lila.xiangqi.{ Xiangqi, XiangqiRules }

class ApiMoveStreamTest extends munit.FunSuite:
  private def game(id: String) = lila.core.game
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
    .withId(GameId(id))
    .start

  private def metadata(g: Game, full: Boolean): JsObject = Json.obj("id" -> g.id.value, "terminal" -> full)
  private def play(g: Game, uci: String) =
    val move = XiangqiRules.move(g.xiangqi, Xiangqi.Uci.unsafe(uci)).fold(fail(_), identity)
    g.copy(xiangqi = g.xiangqi.applyMove(move).fold(fail(_), identity))

  test("subscription precedes initial read, takeback rewinds, and finish closes the same stream"):
    given system: ActorSystem = ActorSystem("spectator-history")
    given Executor = system.dispatcher
    given Materializer = Materializer(system)
    val initial = game("watch001")
    val first = play(initial, "a4a5")
    val firstRead = Promise[Game]()
    val subscribed = Promise[Unit]()
    val current = AtomicReference(initial)
    val stream = ApiMoveStream.frames(
      initial.id,
      false,
      () => if subscribed.trySuccess(()) then firstRead.future else fuccess(current.get()),
      metadata
    )
    val sink = stream.runWith(Sink.queue())
    def pull() = Await.result(sink.pull(), 5.seconds)
    try
      Await.result(subscribed.future, 5.seconds)
      current.set(first)
      Bus.publishDyn(
        MoveGameEvent(first, first.position.fen, Xiangqi.Uci.unsafe("a4a5")),
        MoveGameEvent.makeChan(initial.id)
      )
      firstRead.success(initial)
      assertEquals(pull(), Some(metadata(initial, false)))
      assertEquals(pull().flatMap(o => (o \ "moveIndex").asOpt[Int]), Some(0))
      assertEquals(pull().flatMap(o => (o \ "lm").asOpt[String]), Some("a4a5"))
      current.set(initial)
      Bus.publishDyn(BoardTakeback(initial), BoardTakeback.makeChan(initial.id))
      val rewind = pull().get
      assertEquals((rewind \ "moveIndex").as[Int], 0)
      assertEquals((rewind \ "fen").as[String], initial.position.fen)
      val ended = initial.copy(status = Status.Resign)
      current.set(ended)
      Bus.pub(FinishGame(ended, ByColor(None, None)))
      assertEquals(pull(), Some(metadata(ended, true)))
      assertEquals(pull(), None)
    finally
      sink.cancel()
      Await.result(system.terminate(), 10.seconds)

  test("opening a historical abort publishes the outcome and completes without another event"):
    given system: ActorSystem = ActorSystem("spectator-abort")
    given Executor = system.dispatcher
    val ended = game("watch002").abort
    try
      val frames = Await.result(
        ApiMoveStream.frames(ended.id, true, () => fuccess(ended), metadata).runWith(Sink.seq),
        5.seconds
      )
      assertEquals(frames.size, 3)
      assertEquals(frames.last, metadata(ended, true))
    finally Await.result(system.terminate(), 10.seconds)

  test("three-ply spectator delay applies to the new history after every correction"):
    given system: ActorSystem = ActorSystem("spectator-delay")
    given Executor = system.dispatcher
    val root = game("watch003").copy(clock = Some(Clock(Clock.LimitSeconds(300), Clock.IncrementSeconds(0))))
    val one = play(root, "a4a5")
    val four = play(play(play(one, "a7a6"), "c4c5"), "c7c6")
    val current = AtomicReference(four)
    val sink =
      ApiMoveStream.frames(root.id, true, () => fuccess(current.get()), metadata).runWith(Sink.queue())
    def pull() = Await.result(sink.pull(), 5.seconds).get
    try
      assertEquals(pull(), metadata(four, false))
      assertEquals((pull() \ "moveIndex").as[Int], 0)
      assertEquals((pull() \ "lm").as[String], "a4a5")
      current.set(one)
      Bus.publishDyn(BoardTakeback(one), BoardTakeback.makeChan(root.id))
      assertEquals(pull(), Json.obj("moveIndex" -> -1))
      val ended = one.copy(status = Status.Draw)
      current.set(ended)
      Bus.pub(FinishGame(ended, ByColor(None, None)))
      assertEquals((pull() \ "moveIndex").as[Int], 0)
      assertEquals((pull() \ "moveIndex").as[Int], 1)
      assertEquals(pull(), metadata(ended, true))
      assertEquals(Await.result(sink.pull(), 5.seconds), None)
    finally
      sink.cancel()
      Await.result(system.terminate(), 10.seconds)
