package lila.puzzle

import java.util.concurrent.atomic.AtomicInteger
import scala.concurrent.Await
import chess.Rated
import org.apache.pekko.actor.ActorSystem
import reactivemongo.api.{ AsyncDriver, DB }

import lila.core.config.{ CollName, RateLimit }
import lila.core.history.{ HistoryApi, PuzzleObjective }
import lila.core.perf.Perf
import lila.core.user.{ Count, KidMode, Plan, UserEnabled }
import lila.db.AsyncColl
import lila.db.dsl.{ *, given }

class MobilePuzzleFinisherTest extends munit.FunSuite:
  test("mobile batch retries commit scoring, puzzle stats and rating history once across service instances"):
    val uri = sys.env.get("LIXIANGQI_PUZZLE_ATTEMPT_TEST_URI")
    assume(uri.isDefined)
    given Executor = scala.concurrent.ExecutionContext.global
    given system: ActorSystem = ActorSystem("mobile-puzzle-finisher-test")
    given Scheduler = system.scheduler
    given RateLimit = RateLimit.No
    given play.api.Mode = play.api.Mode.Test
    def await[A](future: Fu[A]): A = Await.result(future, 45.seconds)
    val driver = AsyncDriver()
    try
      val prefix = "mobile_finisher_" + java.util.UUID.randomUUID().toString.replace("-", "")
      val alias = uri.get.replace("127.0.0.1", "localhost")
      def database(name: String, endpoint: String) =
        await(driver.connect(endpoint).flatMap(_.database(prefix + name)))
      val db = database("_puzzles", uri.get)
      val accounts = database("_accounts", alias)
      val history = database("_history", uri.get)
      try
        await(PuzzleMobileAttempts.checkStores(List(uri.get, alias))(fuccess(List(db, accounts, history))))
        exercise(db, accounts, history)
      finally await(Future.sequence(List(db, accounts, history).map(_.drop())))
    finally
      try await(driver.close())
      finally await(system.terminate())

  private def exercise(db: DB, accountDb: DB, historyDb: DB)(using
      Executor,
      Scheduler,
      RateLimit,
      play.api.Mode
  ): Unit =
    def await[A](future: Fu[A]): A = Await.result(future, 45.seconds)
    def coll(name: String, owner: DB = db) =
      AsyncColl(CollName(name), () => fuccess(owner.collection[Coll](name)))
    val colls =
      PuzzleColls(coll("puzzles"), coll("rounds"), coll("paths"), coll("publications"), coll("stats"))
    val accounts = coll("perfs", accountDb)
    val history = coll("history4", historyDb)
    val receipts = coll("receipts")
    List(colls.puzzle, colls.round, colls.userStats, accounts, history, receipts).foreach(c =>
      await(c(_.create()))
    )
    val cache = lila.memo.CacheApi()
    val perfs = lila.user.UserPerfsRepo(accountDb.collection[Coll](accounts.name.value))
    val users = lila.user.UserApi(lila.user.UserRepo(accountDb.collection[Coll]("users")), perfs, cache)
    val histories = lila.history.HistoryApi(history.failingSilently(), users, cache)
    val stats = PuzzleStatsApi(colls)
    val api = PuzzleApi(colls, PuzzleTrustApi(colls, users), PuzzleCountApi(colls, cache))
    val path = PuzzlePathApi(colls)
    val sessions = PuzzleSessionApi(path, cache)
    def service(historyApi: HistoryApi = histories) =
      PuzzleFinisher(
        api,
        users,
        historyApi,
        stats,
        colls,
        PuzzleMobileAttempts(receipts, colls.puzzle),
        KidsRewards(coll("rewards"))
      )
    val userId = UserId("retry-tester")
    given me: Me = Me(
      User(
        id = userId,
        username = UserName("Retry-Tester"),
        count = Count(0, 0, 0, 0, 0),
        enabled = UserEnabled.Yes,
        roles = Nil,
        playTime = None,
        title = None,
        createdAt = nowInstant.minusSeconds(86400),
        seenAt = None,
        kid = KidMode.No,
        lang = None,
        plan = Plan(0, false, false, None),
        hasEmail = true
      )
    )
    given initial: Perf = lila.rating.Perf.defaultPuzzle
    val angle = PuzzleAngle.mix
    sessions.set(
      PuzzleSession(PuzzleSettings.default, PuzzlePath.Id("mix|top|test"), 0, initial.intRating, Set.empty)
    )
    val token = Some("0123456789abcdef0123456789abcdef")
    def solution(id: String, win: Boolean, rated: Boolean = true) =
      PuzzleForm.batch.Solution(PuzzleId(id), PuzzleWin(win), Rated(rated), attempt = token)
    def adult(solutions: PuzzleForm.batch.Solution*) =
      service().batch(angle, solutions.toList, PuzzleSubmission.Client.Adult).map(_.completed)
    def puzzle(id: PuzzleId): Bdoc =
      val fen = lila.xiangqi.Xiangqi.startFen
      $doc(
        "_id" -> id,
        "gameId" -> "testgame",
        "fen" -> fen,
        "line" -> "a4a5 a7a6",
        "sourceSnapshot" -> $doc("initialFen" -> fen, "moves" -> List("a4a5", "a7a6"), "players" -> $arr()),
        "gameSource" -> $doc("type" -> "native"),
        "glicko" -> $doc("r" -> 1500d, "d" -> 100d, "v" -> 0.06d),
        "plays" -> 10,
        "vote" -> 1d,
        "themes" -> List("mateIn1"),
        "retired" -> false,
        "playback" -> $doc("objective" -> "mate", "solutions" -> List(List("a7a6")))
      )
    def plays(id: PuzzleId) = await(colls.puzzle(_.primitiveOne[Int]($id(id), "plays"))).get
    def doc(c: AsyncColl) = await(c(_.byId[Bdoc](userId)))
    def stored = List(colls.round, colls.userStats, accounts, history, colls.puzzle, receipts)
      .map(c => await(c(_.find($empty).sort($sort.asc("_id")).cursor[Bdoc]().listAll())))
    val rated = solution("rate1", true)
    val casual = solution("casl1", false, rated = false)
    val practice = solution("prac1", true)
    val legacy = solution("old01", true).copy(attempt = None)
    List(rated, casual, practice, legacy).foreach(s => await(colls.puzzle(_.insert.one(puzzle(s.id)))))

    // Throw after the real history write. Rounds, stats, account rating and
    // both history fields have all been touched before this point.
    def afterHistory(next: => Funit) = new HistoryApi:
      export histories.{ progresses, lastWeekTopRating, setPerfRating }
      def addPuzzle(
          user: User,
          at: Instant,
          perf: Perf,
          objective: Option[(PuzzleObjective, Perf)],
          db: Option[DB]
      ) =
        histories
          .addPuzzle(user, at, perf, objective, db)
          .flatMap(_ => next)
    val failures = new AtomicInteger()
    val failure = IllegalStateException("injected history failure")
    val interrupted = afterHistory:
      failures.incrementAndGet()
      fufail[Unit](failure)
    val before = stored
    val error = intercept[IllegalStateException]:
      await(service(interrupted).batch(angle, List(rated), PuzzleSubmission.Client.Adult))
    assert(error eq failure, error.toString)
    assertEquals(failures.get(), 1)
    assertEquals(stored, before)

    // Separate service instances do not share the per-puzzle actor sequencer.
    val deliveries = await(Future.sequence(List.fill(3)(adult(rated)))).flatten
    assertEquals(deliveries.length, 3)
    assertEquals(deliveries.count(_.fresh), 1)
    val diff = deliveries.head.diff.value
    assert(diff > 0)
    assert(deliveries.forall(done => done.round.win.yes && done.diff.value == diff))
    assertEquals(plays(rated.id), 11)
    assertEquals(await(stats.find(userId)).mix, WinRate(1, 1))
    assertEquals(await(perfs.byId(userId)).puzzle.intRating.value, initial.intRating.value + diff)
    assert(doc(history).exists(h => h.child("puzzle").nonEmpty && h.child("puzzleMate").nonEmpty))
    await(sessions.onComplete(userId, angle, deliveries.count(_.fresh)))
    val position = await(
      sessions.continueOrCreateSessionFor(angle, color = None, difficulty = None)
    ).positionInPath
    assertEquals(position, 1)

    // The first HTTP response was lost. A later, contradictory payload still
    // receives the committed result and does not repeat mutable effects.
    val committed = stored
    val replayed = await(adult(rated.copy(win = PuzzleWin(false)))).head
    assert(!replayed.fresh)
    assert(replayed.round.win.yes)
    assertEquals(replayed.diff.value, diff)
    await(sessions.onComplete(userId, angle, if replayed.fresh then 1 else 0))
    assertEquals(
      await(sessions.continueOrCreateSessionFor(angle, color = None, difficulty = None)).positionInPath,
      position
    )
    assertEquals(stored, committed)

    // Invalidate three successive snapshots after rating and history writes but before the
    // transaction updates the puzzle. Each independent edit commits before that update starts.
    val disputed = solution("race1", true)
    await(colls.puzzle(_.insert.one(puzzle(disputed.id))))
    val writes = new AtomicInteger()
    val concurrent = afterHistory:
      if writes.incrementAndGet() <= 3 then
        colls.puzzle(_.update.one($id(disputed.id), $inc("outsideEdits" -> 1))).void
      else funit
    val retried = await(service(concurrent).batch(angle, List(disputed), PuzzleSubmission.Client.Adult))
    assertEquals(writes.get(), 4)
    val scored = retried.completed.head
    assert(scored.fresh && scored.round.win.yes)
    assertEquals(plays(disputed.id), 11)
    val afterStats = await(stats.find(userId))
    assertEquals(afterStats.mix, WinRate(2, 2))
    val rating = initial.intRating.value + diff + scored.diff.value
    assertEquals(await(perfs.byId(userId)).puzzle.intRating.value, rating)
    val day = lila.core.history.HistoryDays.between(me.value.createdAt, scored.round.date).toString
    val ratings = doc(history).get
    assertEquals(ratings.child("puzzle").flatMap(_.int(day)), Some(rating))
    val mateRating = afterStats.matePerf.get.intRating.value
    assertEquals(ratings.child("puzzleMate").flatMap(_.int(day)), Some(mateRating))
    val afterRetry = stored
    val duplicate = await(adult(disputed.copy(win = PuzzleWin(false)))).head
    assert(!duplicate.fresh && duplicate.round.win.yes)
    assertEquals(duplicate.diff, scored.diff)
    assertEquals(stored, afterRetry)

    val missing = solution("gone1", false)
    val next = await(adult(missing, casual))
    assertEquals(next.map(_.round.id.puzzleId), List(casual.id))
    assert(next.head.fresh)
    assertEquals(next.head.diff.value, 0)
    val casualCommit = stored
    val retries = await(
      Future.sequence(List.fill(2)(adult(casual.copy(win = PuzzleWin(true)))))
    ).flatten
    assert(retries.forall(done => !done.fresh && !done.round.win.yes && done.diff.value == 0))
    assertEquals(stored, casualCommit)
    assertEquals(plays(casual.id), 11)
    await(api.casual.setCasualIfNotYetPlayed(me.value, await(api.puzzle.find(practice.id)).get))
    val practiceReplies = (1 to 2).map(_ => await(adult(practice)).head)
    assertEquals(practiceReplies.map(_.fresh).toList, List(true, false))
    assert(practiceReplies.forall(_.diff.value == 0))
    assertEquals(await(api.round.find(me.value, practice.id)), None)
    assertEquals(plays(practice.id), 10)
    val receiptsBeforeLegacy = await(receipts(_.countSel($empty)))
    (1 to 2).foreach(_ => assert(await(adult(legacy)).head.fresh))
    assertEquals(plays(legacy.id), 12)
    assertEquals(await(receipts(_.countSel($empty))), receiptsBeforeLegacy)
    val kids = KidsRewards(coll("rewards"))
    val child =
      Me(me.value.copy(id = UserId("retry-kid"), username = UserName("Retry-Kid"), kid = KidMode.Yes))
    def kidBatch(solutions: PuzzleForm.batch.Solution*) =
      await(service().batch(angle, solutions.toList, PuzzleSubmission.Client.Kids)(using child, initial))
    def submit(id: String, win: Boolean, rated: Boolean, attempt: Option[String]) =
      kidBatch(solution(id, win, rated).copy(solved = Some(true), attempt = attempt))
    for (id, firstWin, unhinted) <- List(
        ("kwin1", true, true),
        ("kloss", false, true),
        ("khint", true, false)
      )
    do
      await(colls.puzzle(_.insert.one(puzzle(PuzzleId(id)))))
      submit(id, firstWin, unhinted, token)
      submit(id, true, true, token)
      submit(id, true, true, None)
    val oldWin = solution("kold1", true).copy(attempt = None)
    await(colls.puzzle(_.insert.one(puzzle(oldWin.id))))
    assertEquals(await(kids.earned(child.userId)), 1L)
    kidBatch(oldWin, oldWin)
    assertEquals(await(kids.earned(child.userId)), 1L)
    // A single solved answer can earn one receipt even without an attempt ID.
    val unkeyed = solution("kleg1", true).copy(attempt = None, solved = Some(true))
    await(colls.puzzle(_.insert.one(puzzle(unkeyed.id))))
    for _ <- 1 to 2 do
      val delivery = kidBatch(unkeyed)
      assertEquals(delivery.completed.map(_.round.id.puzzleId), List(unkeyed.id))
      assertEquals(await(kids.earned(child.userId)), 2L)
    val bulk = solution("kbulk", true).copy(attempt = None, solved = Some(true))
    await(colls.puzzle(_.insert.one(puzzle(bulk.id))))
    kidBatch(bulk, bulk)
    val mixed = solution("kmix1", false).copy(attempt = None)
    await(colls.puzzle(_.insert.one(puzzle(mixed.id))))
    kidBatch(mixed, mixed.copy(win = PuzzleWin(true), solved = Some(true)))
    assertEquals(await(kids.earned(child.userId)), 2L)
    assertEquals(await(kids.earned(userId)), 0L)
    assertEquals(await(coll("perfs")(_.countSel($empty))), 0)
    assertEquals(await(coll("history4")(_.countSel($empty))), 0)
