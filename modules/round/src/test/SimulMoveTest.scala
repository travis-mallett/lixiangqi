package lila.round

import scala.concurrent.Await
import org.apache.pekko.actor.{ Actor, ActorSystem, Props }
import org.apache.pekko.pattern.ask
import org.apache.pekko.util.Timeout
import chess.{ ByColor, Rated, Status }

import lila.common.Bus
import lila.common.actorBus.*
import lila.core.game.{ Player, Source }
import lila.core.round.SimulMoveEvent
import lila.xiangqi.{ Xiangqi, XiangqiRules }

class SimulMoveTest extends munit.FunSuite:
  test("move publisher suppresses terminal simul switches but retains playable opponent moves"):
    given system: ActorSystem = ActorSystem("simul-move-fixture")
    given Executor = system.dispatcher
    given Timeout = Timeout(5.seconds)
    val initial = lila.core.game
      .newGame(
        xiangqi = Xiangqi.Game.initial,
        players = ByColor(
          Player(GamePlayerId("red1"), chess.White, None, userId = Some(UserId("player"))),
          Player(GamePlayerId("blk1"), chess.Black, None, userId = Some(UserId("host")))
        ),
        rated = Rated.No,
        source = Source.Simul,
        pgnImport = None
      )
      .withId(GameId("simove01"))
      .start
    val move = XiangqiRules.move(initial.xiangqi, Xiangqi.Uci.unsafe("a4a5")).fold(fail(_), identity)
    val moved = initial.copy(
      xiangqi = initial.xiangqi.applyMove(move).fold(fail(_), identity),
      metadata = initial.metadata.copy(simulId = Some(SimulId("simul001")))
    )
    val collector = system.actorOf(Props(new Actor:
      private var received = List.empty[SimulMoveEvent]
      def receive =
        case event: SimulMoveEvent if event.move.gameId == initial.id => received = received :+ event
        case "snapshot" => sender() ! received))
    Bus.subscribeActorRef[SimulMoveEvent](collector)
    // Move notification itself has no dependency on the finisher, scheduler or UCI cache.
    val player = MovePlayer(null, ScheduleExpiration(_ => ()), null)
    try
      List(Status.Mate, Status.Stalemate, Status.Draw, Status.VariantEnd, Status.Resign).foreach: status =>
        player.notifyMove(move, moved.copy(status = status))
      player.notifyMove(move, moved)
      val events = Await.result((collector ? "snapshot").mapTo[List[SimulMoveEvent]], 5.seconds)
      assertEquals(events.size, 1)
      assertEquals(events.head.opponentUserId, UserId("host"))
      assertEquals(events.head.move.gameId, moved.id)
    finally
      Bus.unsubscribeActorRef[SimulMoveEvent](collector)
      Await.result(system.terminate(), 10.seconds)
