package lila.simul

import chess.{ Clock, IntRating, Status }

private[simul] object SimulFinishTest:
  private val first = GameId("board001")
  private val second = GameId("board002")
  private val host = UserId("host")
  private[simul] def fixture = Simul(
    id = SimulId("simul001"),
    name = "Standard fixture",
    status = SimulStatus.Started,
    clock = SimulClock(
      Clock.Config(Clock.LimitSeconds(300), Clock.IncrementSeconds(0)),
      Clock.LimitSeconds(0),
      Clock.LimitSeconds(0)
    ),
    applicants = Nil,
    pairings = List(first, second).zipWithIndex.map: (id, index) =>
      SimulPairing(
        SimulPlayer(UserId(s"player$index"), chess.variant.Standard, IntRating(1500), None),
        id,
        Status.Started,
        None,
        if index == 0 then chess.White else chess.Black
      ),
    variants = List(chess.variant.Standard),
    position = None,
    createdAt = nowInstant,
    hostId = host,
    hostRating = IntRating(1500),
    hostProvisional = None,
    hostGameId = Some(second.value),
    startedAt = Some(nowInstant),
    finishedAt = None,
    hostSeenAt = None,
    color = None,
    text = "",
    featurable = None,
    conditions = SimulCondition.All.empty
  )

class SimulFinishTest extends munit.FunSuite:
  import SimulFinishTest.*

  test("non-current board finish updates host score without completing the simul"):
    val updated = fixture.finishGame(first, Status.Mate, Some(host)).get
    assertEquals((updated.wins, updated.draws, updated.losses, updated.ongoing), (1, 0, 0, 1))
    assertEquals(updated.ongoingGameIds, List(second))
    assertEquals(updated.hostGameId, Some(second.value))
    assert(updated.isRunning)

  test("final board completes once even though finished simuls are still isStarted"):
    val one = fixture.finishGame(first, Status.Resign, Some(host)).get
    val done = one.finishGame(second, Status.Mate, Some(UserId("player1"))).get
    assertEquals((done.wins, done.losses, done.ongoing), (1, 1, 0))
    assert(done.isFinished)
    assert(done.isStarted)
    assert(done.finishedAt.isDefined)
    assertEquals(done.hostGameId, None)
    assert(done.finishGame(second, Status.Mate, Some(UserId("player1"))).isEmpty)

  test("duplicate non-final finish cannot overwrite an already recorded result"):
    val one = fixture.finishGame(first, Status.Mate, Some(host)).get
    assert(one.finishGame(first, Status.Draw, None).isEmpty)

  test("stale missing-board reconciliation closes UnknownFinish without inventing a winner"):
    val repaired = fixture.finishGame(first, Status.UnknownFinish, None).get
    assertEquals(repaired.ongoingGameIds, List(second))
    assertEquals(repaired.pairings.head.wins, None)
    assert(repaired.finishGame(first, Status.Mate, Some(host)).isEmpty)
    val done = repaired.finishGame(second, Status.Draw, None).get
    assert(done.isFinished)
    assert(done.finishGame(second, Status.UnknownFinish, None).isEmpty)

  test("unknown boards and non-terminal statuses are no-ops"):
    assert(fixture.finishGame(GameId("unknown1"), Status.Mate, Some(host)).isEmpty)
    assert(fixture.finishGame(first, Status.Started, None).isEmpty)

  test("created simuls do not accept finish events"):
    assert(
      fixture
        .copy(status = SimulStatus.Created, startedAt = None)
        .finishGame(first, Status.Mate, Some(host))
        .isEmpty
    )
