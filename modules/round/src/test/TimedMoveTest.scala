package lila.round

import chess.{ Black, ByColor, Centis, Clock, MoveMetrics, Rated, Timestamp, Timestamper, White }
import java.time.Instant

import lila.core.game.{ MoveTimeLimit, Player, Source }
import lila.core.id.{ SwissId, TourId }
import lila.game.GameExt.{ finish, firstMoveDeadlineMillis }
import lila.xiangqi.{ Xiangqi, XiangqiRules }

class TimedMoveTest extends munit.FunSuite:
  private class TestTime(var millis: Long) extends Timestamper:
    def now = Timestamp(millis)

  private def arena(time: TestTime): Game =
    val game = lila.core.game
      .newGame(
        xiangqi = Xiangqi.Game.initial,
        players = ByColor(
          Player(GamePlayerId("red1"), White, aiLevel = None),
          Player(GamePlayerId("blk1"), Black, aiLevel = None)
        ),
        rated = Rated.No,
        source = Source.Arena,
        pgnImport = None,
        clock = Some(Clock(Clock.LimitSeconds(300), Clock.IncrementSeconds(10)).copy(timestamper = time))
      )
      .start
      .sloppy
    game.copy(
      movedAt = Instant.ofEpochMilli(time.millis),
      metadata = game.metadata.copy(tournamentId = Some(TourId("testtour")))
    )

  test("only a live game still at the ply limit can be forced to a draw"):
    import RoundGame.*
    val game = arena(TestTime(10000))
    val limit = lila.game.Game.maxPlies.value
    def at(ply: Int) =
      val state = game.xiangqi.state.copy(ply = ply)
      game.copy(xiangqi = Xiangqi.Game.fromState(game.xiangqi.initialFen, state).fold(fail(_), identity))

    val capped = at(limit)
    assert(capped.requiresPlyLimitDraw)
    assert(at(limit + 1).requiresPlyLimitDraw)
    assert(!at(limit - 1).requiresPlyLimitDraw)
    assert(!capped.finish(chess.Status.Mate, Some(Black)).requiresPlyLimitDraw)
    assert(!capped.finish(chess.Status.Resign, Some(White)).requiresPlyLimitDraw)
    assert(!capped.finish(chess.Status.Draw, None).requiresPlyLimitDraw)
    assert(!capped.finish(chess.Status.Aborted, None).requiresPlyLimitDraw)

  private def play(g: Game, at: Long, metrics: MoveMetrics = MoveMetrics()): TimedMove =
    TimedMove(g, g.position.legalMoves.head, false, metrics, at).fold(fail(_), identity)

  private def accepted(result: TimedMove): Game = result match
    case TimedMove.Applied(progress, _, _) => progress.game
    case other => fail(s"Expected an accepted move, got $other")

  test("5+10 arena gives each player 25 seconds for their own first move"):
    val start = arena(TestTime(1000))
    val deadline = start.firstMoveDeadlineMillis.get
    assertEquals(deadline, 26000L)
    assertEquals(play(start, deadline), TimedMove.NoStart)
    assertEquals(play(start, deadline + 500), TimedMove.NoStart)
    val reply = accepted(play(start, deadline - 1))
    assertEquals(reply.turnColor, Black)
    assertEquals(reply.firstMoveDeadlineMillis, Some(reply.movedAt.toEpochMilli + 25000))
    assertEquals(play(reply, reply.firstMoveDeadlineMillis.get), TimedMove.NoStart)
    val running = accepted(play(reply, reply.firstMoveDeadlineMillis.get - 1))
    assertEquals(running.firstMoveDeadlineMillis, None)
    assert(running.clock.exists(_.isRunning))
    assertEquals(start.playedPlies.value, 0)

  test("ranked flags before either seat's first move have no result, even with a running clock"):
    val time = TestTime(10000)
    val casual = arena(time)
    val ranked = casual.copy(
      rated = Rated.Yes,
      rankTrack = Some(lila.core.rank.RankTrackId.xiangqi),
      clock = casual.clock.map(_.start),
      moveTimeLimit = Some(MoveTimeLimit(1)),
      metadata = casual.metadata.copy(tournamentId = None)
    )
    val tour = ranked.copy(metadata = casual.metadata)
    val swiss = ranked.copy(metadata = ranked.metadata.copy(swissId = Some(SwissId("testswis"))))
    for g <- List(tour, swiss) do
      assertEquals(g.finish(chess.Status.NoStart, Some(Black)).winnerColor, Some(Black))
    val reply = accepted(play(ranked, 10100))
    val running = accepted(play(reply, 10200))
    for g <- List(ranked, reply) do
      assertEquals(play(g, 15000), TimedMove.Flagged)
      for status <- List(
          chess.Status.Outoftime,
          chess.Status.NoStart,
          chess.Status.Timeout,
          chess.Status.Resign
        )
      do
        val finished = g.finish(status, Some(!g.turnColor))
        assert(finished.aborted && !finished.finished && !finished.drawn)
        assertEquals(finished.winnerColor, None)
        assertEquals(finished.loserUserId, None)
        assertEquals(finished.outcome, None)
        assert(!finished.clock.exists(_.isRunning))
    assertEquals(running.finish(chess.Status.Outoftime, Some(Black)).winnerColor, Some(Black))
    assertEquals(casual.finish(chess.Status.NoStart, Some(Black)).winnerColor, Some(Black))

  test("an expired ranked correspondence turn is abandoned until both players have moved"):
    val initial = arena(TestTime(1000))
    val track = lila.core.rank.RankTrackId.forMode(lila.core.rank.RankTrackId.xiangqi, true)
    val game = initial.copy(
      rated = Rated.Yes,
      rankTrack = Some(track),
      clock = None,
      daysPerTurn = Some(scalalib.model.Days(1)),
      metadata = initial.metadata.copy(tournamentId = None, source = Some(Source.Friend))
    )
    val reply = accepted(play(game.copy(movedAt = nowInstant), nowMillis))
    val running = accepted(play(reply, nowMillis))
    for g <- List(game, reply, running) do
      val expired = g.copy(movedAt = Instant.ofEpochMilli(1000))
      assert(expired.outoftime(withGrace = true))
      val result = expired.finish(chess.Status.Outoftime, Some(!g.turnColor))
      assertEquals(result.aborted, g != running)
      assertEquals(result.winnerColor, Option.when(g == running)(Black))

  test("bank and move limit use receipt time even when the round processes a move later"):
    val time = TestTime(10000)
    val initial = arena(time)
    val bank = initial.clock.get.setRemainingTime(White, Centis(100)).start
    val running = initial.copy(clock = Some(bank))
    time.millis += 5000
    val next = accepted(play(running, 10990))
    assertEquals(next.clock.get.remainingTime(White), Centis(1001))
    assertEquals(next.clock.get.timer, Some(time.now))
    time.millis += 100
    assertEquals(next.clock.get.remainingTime(Black), Centis(29990))
    assertEquals(play(running, 11000), TimedMove.Flagged)
    val longBank = running.copy(
      clock = Some(bank.setRemainingTime(White, Centis(30000))),
      moveTimeLimit = Some(MoveTimeLimit(1))
    )
    accepted(play(longBank, 10990))
    assertEquals(play(longBank, 11000), TimedMove.Flagged)

  test("bounded lag compensation can save a running clock but never extend the no-start deadline"):
    val time = TestTime(10000)
    val initial = arena(time)
    val metrics = MoveMetrics(clientLag = Some(Centis(10)))
    val running = initial.copy(clock = initial.clock.map(_.setRemainingTime(White, Centis(100)).start))
    accepted(play(running, 11050, metrics))
    assertEquals(play(running, 14000, metrics), TimedMove.Flagged)
    assertEquals(play(initial, initial.firstMoveDeadlineMillis.get, metrics), TimedMove.NoStart)

  test("checkmate counts when it beats the clock and loses at the deadline"):
    val time = TestTime(10000)
    val initial = arena(time)
    val position =
      XiangqiRules.initialGame(Some("4k4/9/9/9/9/9/3R5/R8/9/5K3 w - - 0 1")).fold(fail(_), identity)
    val game = initial.copy(
      xiangqi = position,
      clock = initial.clock.map(_.setRemainingTime(White, Centis(100)).start)
    )
    def mate(at: Long) =
      TimedMove(game, Xiangqi.Uci.unsafe("a3e3"), false, MoveMetrics(), at).fold(fail(_), identity)
    time.millis += 6000
    assertEquals(accepted(mate(10990)).position.termination, Some("checkmate"))
    assertEquals(mate(11000), TimedMove.Flagged)

  test("the final bank stops at the first limit reached even if the flag check arrives later"):
    val time = TestTime(10000)
    val initial = arena(time)
    val running = initial.copy(clock = initial.clock.map(_.start), moveTimeLimit = Some(MoveTimeLimit(1)))
    time.millis += 6000
    def bank(g: Game) = g.clock.get.remainingTime(White)
    assertEquals(bank(running.finish(chess.Status.Outoftime, Some(Black))), Centis(29900))
    assertEquals(bank(running.finish(chess.Status.Draw, None, drawOnFlag = true)), Centis(29900))
    assertEquals(bank(running.finish(chess.Status.Resign, Some(Black))), Centis(29400))
    val shortBank = running.copy(clock = running.clock.map(_.setRemainingTime(White, Centis(50))))
    assertEquals(bank(shortBank.finish(chess.Status.Outoftime, Some(Black))), Centis(0))
