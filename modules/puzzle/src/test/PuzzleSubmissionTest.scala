package lila.puzzle

import chess.Rated
import play.api.libs.json.Json
import scala.concurrent.Await
import reactivemongo.api.AsyncDriver
import lila.core.config.CollName
import lila.core.net.Origin
import lila.db.AsyncColl
import lila.db.dsl.*
import lila.puzzle.PuzzleForm.batch.{ Solution, SolveData, given }
import lila.puzzle.PuzzleSubmission.Client
import lila.xiangqi.{ Xiangqi, XiangqiRules }

class PuzzleSubmissionTest extends munit.FunSuite:
  private given Executor = scala.concurrent.ExecutionContext.global
  private val puzzle = PuzzleFixture.puzzle
  private val token = "00112233445566778899aabbccddeeff"
  private val win = Solution(puzzle.id, PuzzleWin(true), attempt = Some(token))
  private val adult = win.copy(moves = Some(1), elapsedMillis = Some(3000))
  private val kids = win.copy(solved = Some(true))

  test("the web form and JSON batch bind bounded UCI lines while existing outboxes may omit them"):
    val fields = Map("win" -> "true", "rated" -> "true")
    val data = Json.obj("id" -> "abcde", "win" -> true, "rated" -> true, "attempt" -> token)
    assertEquals(PuzzleForm.round.bind(fields).get.line, None)
    assertEquals(data.as[Solution].line, None)
    val line = List("a1a10", "e10d10", "a10d10")
    assertEquals(PuzzleForm.round.bind(fields + ("line" -> line.mkString(" "))).get.line, Some(line))
    assertEquals((data ++ Json.obj("line" -> line)).as[Solution].line, Some(line))
    val proof = fields ++ Map("line" -> "a1a10", "continuation" -> "e10d10 a10d10")
    assertEquals(PuzzleForm.round.bind(proof).get.continuation, Some(line.tail))
    assert(PuzzleForm.round.bind(proof - "line").hasErrors)
    assert((data ++ Json.obj("continuation" -> line.tail)).validate[Solution].isError)
    assertEquals(
      (data ++ Json.obj("line" -> line.take(1), "continuation" -> line.tail)).as[Solution].continuation,
      Some(line.tail)
    )
    for invalid <- List(List("b0b1"), List("d8d11"), List("junk"), List.fill(257)("a1a2")) do
      assert(PuzzleForm.round.bind(fields + ("line" -> invalid.mkString(" "))).hasErrors)
      assert((data ++ Json.obj("line" -> invalid)).validate[Solution].isError)
      assert(PuzzleForm.round.bind(proof + ("continuation" -> invalid.mkString(" "))).hasErrors)
      assert((data ++ Json.obj("continuation" -> invalid)).validate[Solution].isError)
    assert((data ++ Json.obj("line" -> Json.arr())).validate[Solution].isError)
    assert(Json.obj("solutions" -> List.fill(99)(data)).validate[SolveData].isSuccess)
    assert(Json.obj("solutions" -> List.fill(100)(data)).validate[SolveData].isError)

  test("only complete stored branches win, including a branch ending in a defender reply"):
    val branches = puzzle.copy(playback =
      puzzle.playback.copy(solutions = puzzle.playback.solutions :+ Vector("c7c6", "b1c3", "c6c5"))
    )
    for line <- branches.playback.solutions do
      val sol = kids.copy(line = Some(line.toList))
      val result = PuzzleSubmission.judge(branches, sol, Client.Kids, single = true)
      assert(result.win.yes && result.rated.yes)
    for line <- List(List("a7a6"), List("a7a5"), List("a4a5", "a7a6", "b1c3"), List("c7c6", "b1c3")) do
      val sol = adult.copy(line = Some(line))
      val result = PuzzleSubmission.judge(branches, sol, Client.Web, single = true)
      assert(result.win.no && result.rated.no)
    val miss = adult.copy(win = PuzzleWin(false), line = Some(branches.playback.solutions.head.toList))
    assert(PuzzleSubmission.judge(branches, miss, Client.Web, single = true).win.no)

  test("a legal alternative checkmate wins for adults, with no trailing moves or Kids shortcut"):
    val mate = puzzle.copy(
      fen = "4k4/3P5/9/8p/9/9/3R5/R8/9/5K3 b - - 0 1",
      line = NonEmptyList.of(Xiangqi.Uci.unsafe("i7i6"), Xiangqi.Uci.unsafe("a3e3")),
      playback = Puzzle.Playback("mate", Vector(Vector("a3e3")), None)
    )
    assert(mate.solutionVariation.moves.last.state.mate)
    val alternative = adult.copy(line = Some(List("d4e4")), elapsedMillis = Some(330))
    assert(XiangqiRules.move(mate.initialGame, Xiangqi.Uci.unsafe("d4e4")).toOption.get.state.mate)
    for client <- List(Client.Web, Client.Adult) do
      val result = PuzzleSubmission.judge(mate, alternative, client, single = true)
      assert(result.win.yes && result.rated.yes)
    assert(PuzzleSubmission.judge(mate, alternative, Client.Kids, single = true).win.no)
    for line <- List(List("d4e4", "e10e9"), List("a3b3"), List("d4d1", "e10e9")) do
      val sol = adult.copy(line = Some(line))
      assert(PuzzleSubmission.judge(mate, sol, Client.Web, single = true).win.no)

  test("tactical alternatives must retain their gain through legal replies and immediate recaptures"):
    val tactic = puzzle.copy(
      fen = "4k4/9/9/8p/p2p5/9/3R5/R8/9/5K3 b - - 0 1",
      line = NonEmptyList.of(Xiangqi.Uci.unsafe("i7i6"), Xiangqi.Uci.unsafe("a3a6")),
      playback = Puzzle.Playback("tactic", Vector(Vector("a3a6")), Some(200))
    )
    val alternative = adult.copy(
      line = Some(List("d4d6")),
      elapsedMillis = Some(740),
      continuation = Some(List("e10e9"))
    )
    def accepted(sol: Solution, p: Puzzle = tactic) =
      PuzzleSubmission.judge(p, sol, Client.Web, single = true).rated.yes
    assert(accepted(alternative))
    assert(!accepted(alternative.copy(elapsedMillis = Some(0))))
    assert(!accepted(alternative.copy(line = Some(List("a3a4")))))
    assert(!accepted(alternative.copy(continuation = None)))
    assert(!accepted(alternative.copy(continuation = Some(List("e10e8")))))
    assert(!accepted(alternative.copy(continuation = Some(List("a6a5", "a3a4", "a5a4")))))
    val recapture = tactic.copy(fen = "4k4/9/3r5/8p/p2p5/9/3R5/R8/9/5K3 b - - 0 1")
    assert(!accepted(alternative, recapture), "the offered quiet reply omits a legal recapture")

  test("native and AppAuth grants preserve both clients without trusting a request label"):
    def app(origin: String, kid: Boolean, scope: Boolean, requested: Boolean) =
      PuzzleSubmission.client(Some(Origin(origin)), kid, scope, requested)
    for origin <- List("org.lixiangqi.mobile://", "com.lixiangqi.mobile://") do
      assertEquals(app(origin, false, false, false), Client.Adult)
      assertNotEquals(app(origin, true, true, true), Client.Kids)
    val child = "org.lixiangqi.kids://"
    assertEquals(app(child, true, true, true), Client.Kids)
    assertEquals(app(child, true, false, true), Client.Other)
    assertEquals(app(child, false, true, true), Client.Other)
    assertEquals(app(child, true, true, false), Client.Other)
    assertEquals(app("https://other.example", true, true, true), Client.Other)
    assertEquals(PuzzleSubmission.client(None, true, true, true), Client.Other)

  test("unverified bursts and zero-time wins cannot update either Glicko or a leaderboard count"):
    for (sol, client) <- List(adult -> Client.Adult, kids -> Client.Kids) do
      val single = PuzzleSubmission.judge(puzzle, sol, client, single = true)
      assert(single.rated.yes)
      assert(PuzzleSubmission.judge(puzzle, sol, client, single = false).rated.no)
      val legacy = sol.copy(attempt = None, moves = None, elapsedMillis = None)
      assert(PuzzleSubmission.judge(puzzle, legacy, client, single = true).rated.yes)
      assert(
        PuzzleSubmission.judge(puzzle, legacy.copy(win = PuzzleWin(false)), client, single = true).rated.yes
      )
      assert(PuzzleSubmission.judge(puzzle, legacy, Client.Other, single = true).rated.no)
      assert(
        PuzzleSubmission.judge(puzzle, sol.copy(elapsedMillis = Some(0)), client, single = true).rated.no
      )
      assert(PuzzleSubmission.judge(puzzle, sol, Client.Other, single = true).rated.no)
      assert(PuzzleSubmission.judge(puzzle, sol, Client.Web, single = true).rated.no)
    val instant = adult.copy(line = Some(puzzle.playback.solutions.head.toList), elapsedMillis = Some(1))
    assert(PuzzleSubmission.judge(puzzle, instant, Client.Other, single = false).rated.no)
    assert(PuzzleSubmission.judge(puzzle, instant, Client.Web, single = true).rated.yes)
    val untimed = instant.copy(elapsedMillis = None)
    assert(PuzzleSubmission.judge(puzzle, untimed, Client.Web, single = true).rated.no)
    val bulk = instant.copy(elapsedMillis = Some(3000), solved = Some(true))
    assert(PuzzleSubmission.judge(puzzle, bulk, Client.Kids, single = false).rated.no)

  test("one shared hourly solve budget charges a batch, individual completions and streak results"):
    given lila.core.config.RateLimit = lila.core.config.RateLimit.Yes
    val limit = lila.memo
      .RateLimit[String](PuzzleSubmission.credits, PuzzleSubmission.window, "puzzle.test", log = false)
    def solve(cost: Int = 1): Int = limit("one", 429, cost)(200)
    assertEquals(PuzzleSubmission.window, 1.hour)
    assertEquals(solve(99), 200)
    (1 to 301).foreach(_ => assertEquals(solve(), 200))
    assertEquals(solve(), 429)
    assertEquals(solve(99), 429)
    assertEquals(limit("two", 429)(200), 200)

  test("a brief run of fast answers fits, then the account needs a server-clock credit"):
    val now = java.time.Instant.parse("2026-01-01T00:00:00Z")
    val first = PuzzleSubmission.nextCredit(None, now)
    val second = PuzzleSubmission.nextCredit(Some(first), now)
    val third = PuzzleSubmission.nextCredit(Some(second), now)
    intercept[PuzzleSubmission.TooSoon.type](PuzzleSubmission.nextCredit(Some(third), now))
    intercept[PuzzleSubmission.TooSoon.type](PuzzleSubmission.nextCredit(Some(third), now.plusMillis(1499)))
    assertEquals(PuzzleSubmission.nextCredit(Some(third), now.plusMillis(1500)), now.plusMillis(6000))
    assertEquals(PuzzleSubmission.nextCredit(Some(third), now.plusSeconds(30)), now.plusMillis(31500))

  test("a partial batch keeps its original acknowledgements and identifies only retryable rows"):
    val perf = lila.rating.Perf.defaultPuzzle
    val user = UserId("player")
    val ids = List("gone1", "done1", "hold1", "hold2").map(PuzzleId(_))
    val rows = ids.map(id => adult.copy(id = id))
    def run(sol: Solution, current: lila.core.perf.Perf): Fu[Option[PuzzleFinisher.Completed]] =
      sol.id.value match
        case "gone1" => fuccess(None)
        case "done1" =>
          fuccess(
            Some(
              PuzzleFinisher.Completed(
                PuzzleRound(PuzzleRound.Id(user, sol.id), sol.win, None, nowInstant),
                current,
                chess.rating.IntRatingDiff(7),
                true
              )
            )
          )
        case "hold1" => fufail(PuzzleSubmission.TooSoon)
        case _ => fail("no work after throttling")
    val result = Await.result(PuzzleFinisher.scoreBatch(rows, perf)(run), 2.seconds)
    assertEquals(result.completed.map(_.round.id.puzzleId.value), List("done1"))
    assertEquals(
      result.rejected(ids),
      List(ids.head -> "missing", ids(2) -> "rateLimited", ids(3) -> "rateLimited")
    )
    intercept[PuzzleSubmission.TooSoon.type](
      Await.result(PuzzleFinisher.scoreBatch(rows.drop(2), perf)(run), 2.seconds)
    )

  if sys.env.contains("LIXIANGQI_PUZZLE_ATTEMPT_TEST_URI") then
    test("concurrent first answers share credits and throttled retries never lose or duplicate awards"):
      val system = org.apache.pekko.actor.ActorSystem("puzzle-sync-test")
      given Scheduler = system.scheduler
      val driver = new AsyncDriver()
      def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)
      try
        val connection = waitFor(driver.connect(sys.env("LIXIANGQI_PUZZLE_ATTEMPT_TEST_URI")))
        val db = waitFor(
          connection.database("puzzle_sync_test_" + java.util.UUID.randomUUID().toString.replace("-", ""))
        )
        def collection(name: String) = new AsyncColl(CollName(name), () => fuccess(db.collection[Coll](name)))
        val colls = new PuzzleColls(
          collection("puzzles"),
          collection("rounds"),
          collection("path"),
          collection("publication"),
          collection("stats")
        )
        val stats = new PuzzleStatsApi(colls)
        val attempts = new PuzzleMobileAttempts(collection("attempts"), colls.puzzle)
        val rewards = new KidsRewards(collection("rewards"))
        val user = UserId("player")
        val before = lila.rating.Perf.defaultPuzzle
        val now = nowInstant
        def submit(id: String, at: Instant = now, owner: UserId = user) =
          val sol = kids.copy(id = PuzzleId(id))
          val objective = if id == "kid02" then lila.core.history.PuzzleObjective.Tactic
          else lila.core.history.PuzzleObjective.Mate
          attempts.deliver(Some(owner), sol.id, token): tx =>
            val round = PuzzleRound(PuzzleRound.Id(owner, sol.id), sol.win, None, at)
            val done = PuzzleFinisher.Completed(
              round,
              before.copy(nb = before.nb + 1),
              chess.rating.IntRatingDiff(7),
              true,
              Some(before)
            )
            for
              rating <- stats.ratingForSolve(owner, objective, Some(at), tx)
              _ <- stats.recordSolve(owner, Set.empty, sol.win, Some(rating), tx)
              _ <- rewards.mobile(tx, Client.Kids, sol, done)
            yield Some((sol.win, 7, ()))
        try
          val first = waitFor(submit("kid01")).get
          assert(first._2.isDefined)
          waitFor(submit("kid02"))
          val results = waitFor(Future.traverse(List("kid03", "kid04")): id =>
            submit(id).map(_ => id -> true).recover { case PuzzleSubmission.TooSoon => id -> false })
          assertEquals(results.count(_._2), 1)
          val delayed = results.find(!_._2).get._1
          val replay = waitFor(submit("kid01")).get
          assertEquals(replay._1, first._1)
          assertEquals(replay._2, None)
          assertEquals(waitFor(rewards.earned(user)), 3L)
          assertEquals(waitFor(stats.find(user)).mix, WinRate(3, 3))
          assert(waitFor(submit(delayed, owner = UserId("another"))).get._2.isDefined)
          assert(waitFor(submit(delayed, now.plusMillis(1500))).get._2.isDefined)
          assertEquals(waitFor(rewards.earned(user)), 4L)
          assertEquals(waitFor(stats.find(user)).mix, WinRate(4, 4))
          // Independently checked course answers can update an objective without refilling the budget.
          waitFor(attempts.signedTransaction: tx =>
            stats
              .ratingForSolve(user, lila.core.history.PuzzleObjective.Mate, None, tx)
              .flatMap(r => stats.recordSolve(user, Set.empty, kids.win, Some(r), tx)))
          intercept[PuzzleSubmission.TooSoon.type](waitFor(submit("kid08", now.plusMillis(1500))))
          assertEquals(waitFor(stats.find(user)).mix, WinRate(5, 5))

          def award(id: String, answer: Solution, scored: Boolean) =
            val sol = answer.copy(id = PuzzleId(id))
            val round = PuzzleRound(PuzzleRound.Id(user, sol.id), sol.win, None, now)
            val after = if scored then before.copy(nb = before.nb + 1) else before
            val done =
              PuzzleFinisher.Completed(round, after, chess.rating.IntRatingDiff(0), true, Some(before))
            waitFor(attempts.signedTransaction(tx => rewards.mobile(tx, Client.Kids, sol, done)))
          award("kid05", kids, scored = false)
          award("kid06", kids.copy(solved = None), scored = true)
          assertEquals(waitFor(rewards.earned(user)), 4L)
          // A legacy answer has no attempt ID. Its original decision still holds on retry.
          for _ <- 1 to 2 do award("kid07", kids.copy(attempt = None), scored = true)
          assertEquals(waitFor(rewards.earned(user)), 5L)
        finally
          assert(db.name.startsWith("puzzle_sync_test_"))
          waitFor(db.drop())
      finally
        try waitFor(driver.close())
        finally waitFor(system.terminate())
