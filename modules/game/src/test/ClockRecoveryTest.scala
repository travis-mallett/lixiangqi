package lila.game

import chess.{ Black, ByColor, Centis, Clock, MoveMetrics, Rated, Status, Timestamper, White }

import lila.core.game.{ MoveTimeLimit, Player, Source }
import lila.game.GameExt.{ applyMove, finish, startClock }
import lila.xiangqi.{ Xiangqi, XiangqiRules }

class ClockRecoveryTest extends munit.FunSuite:
  private class Time extends Timestamper:
    var millis = 10_000L
    def now = chess.Timestamp(millis)

  private def scheduled(bank: Int) = lila.core.game
    .newGame(
      xiangqi = Xiangqi.Game.initial,
      players = ByColor(
        Player(GamePlayerId("red1"), White, aiLevel = None),
        Player(GamePlayerId("blk1"), Black, aiLevel = None)
      ),
      rated = Rated.No,
      source = Source.Api,
      pgnImport = None,
      clock = Some(Clock(Clock.LimitSeconds(bank), Clock.IncrementSeconds(0))),
      moveTimeLimit = Some(MoveTimeLimit(30, Some(MoveTimeLimit.FirstPhase(1, 5)))),
      moveTimePaused = true
    )
    .withId(GameId("recovery"))
    .copy(createdAt = java.time.Instant.EPOCH, movedAt = java.time.Instant.EPOCH)
    .start

  private def reload(game: CoreGame, time: Time) =
    val codec = BSONHandlers.gameHandler
    val restored = codec.read(codec.write(game))
    restored.copy(clock = restored.clock.map(_.copy(timestamper = time)))

  private def play(game: CoreGame, move: String) =
    val result = XiangqiRules.move(game.xiangqi, Xiangqi.Uci.unsafe(move)).fold(fail(_), identity)
    val next = game.xiangqi.applyMove(result).fold(fail(_), identity)
    val step = game.clock.map(_.step(MoveMetrics(clientLag = Some(Centis(0)))).value)
    game.applyMove(next, result, step).game

  test("a scheduled start and reload during Black's first turn preserve the original move deadline"):
    val time = new Time
    val waiting = reload(scheduled(120), time)
    assert(waiting.moveTimePaused)
    assertEquals(waiting.currentMoveLimit, None)
    assert(!waiting.clock.get.isRunning)
    val started = waiting.startClock.get.game
    time.millis += 1_000
    val redMoved = play(started, "a4a5")
    time.millis += 4_000
    val resumed = reload(redMoved, time)
    assertEquals(resumed.turnColor, Black)
    assertEquals(resumed.startClock, None)
    assertEquals(resumed.moveTimeRemaining, Some(Centis.ofSeconds(1)))
    assertEquals(resumed.effectiveClockRemaining(Black), Some(Centis.ofSeconds(1)))
    assertEquals(resumed.effectiveClockRemaining(White), Some(Centis.ofSeconds(119)))
    val replied = play(resumed, "a7a6")
    assertEquals(replied.moveTimeRemaining, Some(Centis.ofSeconds(30)))
    assertEquals(replied.effectiveClockRemaining(Black), Some(Centis.ofSeconds(116)))
    time.millis += 1_000
    assert(resumed.outoftime(withGrace = false))
    assert(!replied.outoftime(withGrace = false))

  for (bank, finalBank) <- List(120 -> 89, 15 -> 0) do
    test(s"a delayed flag restores the final bank and history after reload with a $bank second clock"):
      val time = new Time
      val started = reload(scheduled(bank), time).startClock.get.game
      time.millis += 1_000
      val first = play(started, "b1c3")
      time.millis += 2_000
      val replied = play(first, "b10c8")
      time.millis += 35_000
      val expired = reload(replied, time)
      assert(expired.outoftime(withGrace = false))
      val finished = expired.finish(Status.Outoftime, Some(Black))
      // GameRepo.finish writes the winner separately from the game and clock data.
      assertEquals(finished.winnerColor, Some(Black))
      val result = reload(finished, time)
      assertEquals(result.flagged, Some(White))
      assert(!result.clock.get.isRunning)
      assertEquals(result.clock.get.remainingTime(White), Centis.ofSeconds(finalBank))
      assertEquals(result.clock.get.remainingTime(Black), Centis.ofSeconds(bank - 2))
      val history = result.clockHistory.get
      assertEquals(history.white, Vector(Centis.ofSeconds(bank - 1), Centis.ofSeconds(finalBank)))
      assertEquals(history.black, Vector(Centis.ofSeconds(bank - 2)))
