package lila.puzzle

import play.api.libs.json.*
import scala.concurrent.Await
import reactivemongo.api.AsyncDriver

import lila.db.AsyncColl
import lila.db.dsl.{ *, given }
import lila.core.config.CollName

class KidsRewardsTest extends munit.FunSuite:
  test("Jiangnan arrival gifts are awarded once at levels 6, 12 and 16"):
    List(
      0L -> 0L,
      2L -> 0L,
      3L -> 1L,
      14L -> 4L,
      15L -> 6L,
      32L -> 11L,
      33L -> 15L,
      44L -> 18L,
      45L -> 24L,
      48L -> 25L
    ).foreach: (coins, expected) =>
      assertEquals(KidsRewards.ingots(coins), expected)

  test("legacy retries retain the original loss even when marked solved"):
    val value = Json
      .obj("id" -> "abcde", "win" -> false, "rated" -> true, "solved" -> true)
      .as[PuzzleForm.batch.Solution]
    assert(!value.win.yes)
    assertEquals(value.solved, Some(true))
    val legacy = Json
      .obj("id" -> "abcde", "win" -> true, "rated" -> true)
      .as[PuzzleForm.batch.Solution]
    assertEquals(legacy.solved, None)

  if sys.env.contains("LIXIANGQI_REWARDS_TEST_URI") then
    test("Mongo preserves historical rewards and the first decision for each user and puzzle"):
      given Executor = scala.concurrent.ExecutionContext.global
      val driver = new AsyncDriver()
      def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)
      val connection = waitFor(driver.connect(sys.env("LIXIANGQI_REWARDS_TEST_URI")))
      val database = waitFor(
        connection.database("kids_rewards_test_" + java.util.UUID.randomUUID().toString.replace("-", ""))
      )
      val coll = new AsyncColl(CollName("receipts"), () => fuccess(database.collection[Coll]("receipts")))
      def service = new KidsRewards(coll)
      val user = UserId("kid-a")
      val other = UserId("kid-b")
      def round(id: String, won: Boolean = true, owner: UserId = user) =
        PuzzleRound(PuzzleRound.Id(owner, PuzzleId(id)), PuzzleWin(won), None, nowInstant)
      try
        assertEquals(waitFor(service.earned(user)), 0L)
        waitFor(coll(_.insert.one($doc("_id" -> round("old").id.toString, "at" -> nowInstant))))
        waitFor(service.record(database, round("old", false), qualified = false))
        waitFor(service.record(database, round("failed", false), qualified = false))
        waitFor(service.record(database, round("failed"), qualified = true))
        waitFor(service.record(database, round("hint"), qualified = false))
        waitFor(service.record(database, round("hint"), qualified = true))
        waitFor(service.record(database, round("prior").copy(fixedAt = Some(nowInstant)), qualified = true))
        assertEquals(waitFor(service.earned(user)), 1L)
        waitFor(service.record(database, round("first"), qualified = true))
        waitFor(service.record(database, round("first"), qualified = true))
        waitFor(service.record(database, round("failed", owner = other), qualified = true))
        assertEquals(waitFor(service.earned(user)), 2L)
        assertEquals(waitFor(service.earned(other)), 1L)
        // A wallet accumulated outside the course does not skip its first step.
        def saved = waitFor(service.progress(user))
        def exercise(n: Int) = waitFor(PuzzleCourse.lesson(n)).get
        def submit(n: Int, win: Boolean, hint: Boolean = false) =
          val item = exercise(n)
          val line = if hint then Nil
          else if win then item.lines.head
          else List((item.states.head \ "legalMoves").as[List[String]].find(_ != item.lines.head.head).get)
          val play = item
            .check(
              Json.obj(
                "id" -> item.id.value,
                "revision" -> item.revision,
                "line" -> line,
                "hint" -> hint,
                "rated" -> true
              )
            )
            .get
          if !hint then waitFor(service.record(database, round(item.id.value, win), qualified = win))
          waitFor(service.course(database, user, play, 0))
        assertEquals(saved.completed, 0)
        submit(1, true)
        submit(1, true)
        assertEquals(saved.completed, 1)
        assertEquals(waitFor(service.earned(user)), 3L)
        submit(2, false, hint = true)
        assertEquals(saved, PuzzleCourse.Progress(1, true, false))
        submit(2, true)
        assertEquals(saved.completed, 2)
        submit(3, false)
        assertEquals(saved, PuzzleCourse.Progress(2, false, true))
        submit(3, true)
        assertEquals(saved, PuzzleCourse.Progress(3, false, false))
        assertEquals(waitFor(service.earned(user)), 3L)
        assertEquals(waitFor(service.progress(other)).completed, 0)
      finally
        waitFor(database.drop())
        waitFor(driver.close())
