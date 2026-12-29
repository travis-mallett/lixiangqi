package lila.round

import scala.concurrent.Await
import chess.{ Black, ByColor, Clock, Rated, White }
import reactivemongo.api.AsyncDriver
import scalalib.model.Days

import lila.core.game.Source
import lila.game.GameExt.applyMove
import lila.xiangqi.{ Banqi, Jieqi, Xiangqi, XiangqiRules }

class ForecastExecutionTest extends munit.FunSuite:
  private def correspondence(root: Xiangqi.Game) = lila.core.game
    .newGame(
      xiangqi = root,
      players = ByColor(
        lila.core.game.Player(GamePlayerId("red1"), White, aiLevel = None),
        lila.core.game.Player(GamePlayerId("blk1"), Black, aiLevel = None)
      ),
      rated = Rated.No,
      source = Source.Friend,
      daysPerTurn = Some(Days(2)),
      pgnImport = None
    )
    .withId(GameId("forecast"))
    .start

  private def play(game: Game, uci: String): Game =
    val move = XiangqiRules.move(game.xiangqi, Xiangqi.Uci.unsafe(uci)).fold(fail(_), identity)
    val next = game.xiangqi.applyMove(move).fold(fail(_), identity)
    game.applyMove(next, move, None).game

  private def line(start: Game, moves: String*) =
    moves.toList
      .scanLeft(start)(play)
      .tail
      .map: g =>
        Forecast.Step(
          g.ply,
          g.xiangqi.moves.last.value,
          g.xiangqi.wxf.last,
          g.position.fen,
          Some(g.position.check)
        )

  private def plan(game: Game, lines: List[Forecast.Step]*) =
    assert(Forecast.valid(lines.toList, game.ply))
    Forecast(game.fullIdOf(Black), lines.toList, java.time.Instant.EPOCH)

  test("after an automatic reply only the matching continuations can trigger another reply"):
    val start = correspondence(Xiangqi.Game.initial)
    val main = line(start, "a4a5", "a7a6", "c4c5", "c7c6")
    val alternative = line(start, "a4a5", "a7a6", "g4g5", "g7g6")
    val otherOpening = line(start, "i4i5", "i7i6", "c4c5", "c7c6")
    val competingReply = line(start, "a4a5", "i7i6", "c4c5", "c7c6")
    val saved = plan(start, main, competingReply, alternative, otherOpening)
    val first = play(start, "a4a5")
    val (pending, reply) = saved(first, first.xiangqi.moves.last).get
    assertEquals(reply.value, "a7a6")
    assertEquals(pending.steps, List(main.tail, alternative.tail))
    assert(pending.version > saved.version)

    val replied = play(first, reply.value)
    val remaining = pending.remaining(replied.ply + 1, replied.xiangqi.moves.lastOption)
    val deviation = play(replied, "e4e5")
    assertEquals(remaining(deviation, deviation.xiangqi.moves.last), None)
    val third = play(replied, "g4g5")
    val (complete, lastReply) = remaining(third, third.xiangqi.moves.last).get
    assertEquals(lastReply.value, "g7g6")
    assertEquals(complete.steps, Nil)
    assert(complete.version > pending.version)
    assertEquals(play(third, lastReply.value).position.fen, alternative.last.fen)

  test("a prediction ending on the opponent's move sends no reply"):
    val start = correspondence(Xiangqi.Game.initial)
    val prediction = plan(start, line(start, "b1c3"))
    val first = play(start, "b1c3")
    assertEquals(prediction(first, first.xiangqi.moves.last), None)

  test("identical Jieqi coordinates select the reply for the observed reveal only"):
    val roles = Jieqi.startingPieces.collect:
      case (square, piece) if piece.role != Xiangqi.Role.General => square.key -> piece.role.key
    def start(deal: Jieqi.Deal) = correspondence(Jieqi.initial(deal).fold(fail(_), identity))
    val actual = start(Jieqi.Deal(roles))
    val hypothetical = start(Jieqi.Deal(roles ++ Map("a4" -> "horse", "b1" -> "soldier")))
    val horse = line(hypothetical, "a4a5", "c7c6", "g4g5")
    val soldier = line(actual, "a4a5", "a7a6", "c4c5")
    val first = play(actual, "a4a5")
    assertNotEquals(horse.head.fen, first.position.fen)
    assertEquals(plan(actual, horse)(first, first.xiangqi.moves.last), None)
    val (pending, reply) = plan(actual, horse, soldier)(first, first.xiangqi.moves.last).get
    assertEquals(reply.value, "a7a6")
    assertEquals(pending.steps, List(soldier.tail))

    val replied = play(first, reply.value)
    val otherDeal = start(Jieqi.Deal(roles ++ Map("a7" -> "horse", "b10" -> "soldier")))
    val otherFen = play(play(otherDeal, "a4a5"), "a7a6").position.fen
    val last = replied.xiangqi.moves.lastOption
    assertNotEquals(otherFen, replied.position.fen)
    assertEquals(pending.remaining(replied.ply + 1, last, Some(otherFen)).steps, Nil)
    assertEquals(
      pending.remaining(replied.ply + 1, last, Some(replied.position.fen)).steps,
      List(soldier.drop(2))
    )

  test("live clocks, completed games and Banqi never enable automatic replies"):
    val game = correspondence(Xiangqi.Game.initial)
    assert(game.forecastable)
    assert(game.copy(daysPerTurn = None).forecastable)
    val clock = Clock(Clock.Config(Clock.LimitSeconds(300), Clock.IncrementSeconds(0)))
    assert(!game.copy(daysPerTurn = None, clock = Some(clock)).forecastable)
    assert(!game.copy(status = chess.Status.Draw).forecastable)
    val deal = Banqi.Deal.read(Banqi.inventory).fold(fail(_), identity)
    assert(!correspondence(Banqi.initial(deal).fold(fail(_), identity)).forecastable)

  private def await[A](f: Fu[A]): A = Await.result(f, 30.seconds)

  private def withForecasts(check: ForecastApi => Unit): Unit =
    val uri = sys.env.get("LIXIANGQI_IN_PLAY_TEST_URI")
    assume(uri.isDefined)
    given Executor = scala.concurrent.ExecutionContext.global
    val driver = new AsyncDriver()
    try
      val connection = await(driver.connect(uri.get))
      val db = await(connection.database("forecast_test_" + java.util.UUID.randomUUID().toString))
      // Exercise the serialized operations the round actor issues, including the real BSON codec.
      try check(new ForecastApi(db.collection("forecast"), fail("Unexpected actor dispatch")))
      finally await(db.drop())
    finally await(driver.close())

  test("a stale browser cannot reactivate a paused plan or overwrite the other player's plan"):
    withForecasts: api =>
      val start = correspondence(Xiangqi.Game.initial)
      val black = start.pov(Black)
      val red = start.pov(White)
      val lines = List(line(start, "a4a5", "a7a6"))
      val active = await(api.saveInRound(black, lines, 0L))
      assertEquals(await(api.snapshot(red)), None)
      val independent = await(api.saveInRound(red, List(line(start, "i4i5", "i7i6", "c4c5")), 0L))
      val paused = await(api.saveInRound(black, Nil, active.version))
      assert(paused.version > active.version)
      assertEquals(await(api.loadForDisplay(black)), None)
      for stale <- List(0L, active.version) do
        val failure = await(api.saveInRound(black, lines, stale).failed)
        assert(failure eq Forecast.OutOfSync)
      val first = play(start, "a4a5")
      assertEquals(await(api.nextMove(first, first.xiangqi.moves.last)), None)
      assertEquals(await(api.snapshot(black)), Some(paused))
      assertEquals(await(api.snapshot(red)), Some(independent))

  test("a retried move cannot fire a reply twice or discard the saved continuation on reconnect"):
    withForecasts: api =>
      val start = correspondence(Xiangqi.Game.initial)
      val main = line(start, "a4a5", "a7a6", "c4c5", "c7c6")
      val saved = await(api.saveInRound(start.pov(Black), List(main), 0L))
      val first = play(start, "a4a5")
      assertEquals(await(api.nextMove(first, Xiangqi.Uci.unsafe("i4i5"))), None)
      assertEquals(await(api.snapshot(start.pov(Black))), Some(saved))
      val reply = await(api.nextMove(first, first.xiangqi.moves.last)).get
      assertEquals(reply.value, "a7a6")
      assertEquals(await(api.nextMove(first, first.xiangqi.moves.last)), None)
      val replied = play(first, reply.value)
      val remaining = await(api.loadForDisplay(replied.pov(Black))).get
      assertEquals(remaining.steps, List(main.drop(2)))
      assert(remaining.version > saved.version)
      val third = play(replied, "c4c5")
      assertEquals(await(api.nextMove(third, third.xiangqi.moves.last)).map(_.value), Some("c7c6"))
      assertEquals(await(api.nextMove(third, third.xiangqi.moves.last)), None)
      val completed = await(api.snapshot(third.pov(Black))).get
      assertEquals(completed.steps, Nil)
      assert(completed.version > remaining.version)
