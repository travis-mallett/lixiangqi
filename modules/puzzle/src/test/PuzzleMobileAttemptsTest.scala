package lila.puzzle

import scala.concurrent.Await
import play.api.libs.json.Json
import reactivemongo.api.AsyncDriver

import lila.core.config.CollName
import lila.db.AsyncColl
import lila.db.dsl.{ *, given }

class PuzzleMobileAttemptsTest extends munit.FunSuite:
  private val token = "0123456789abcdef0123456789abcdef"

  test("mobile delivery keys are optional for legacy clients and validated before lookup"):
    val legacy = Json.obj("id" -> "abcde", "win" -> true, "rated" -> true)
    assert(legacy.as[PuzzleForm.batch.Solution].attempt.isEmpty)
    assertEquals((legacy ++ Json.obj("attempt" -> token)).as[PuzzleForm.batch.Solution].attempt, Some(token))
    assert((legacy ++ Json.obj("attempt" -> "invalid")).validate[PuzzleForm.batch.Solution].isError)

  test("common MongoDB seed hosts accept different database names and connection settings"):
    given Executor = scala.concurrent.ExecutionContext.global
    val base = "mongodb://127.0.0.1:27017"
    def check(other: String) =
      Await.result(
        PuzzleMobileAttempts.checkStores(List(base, other))(
          fufail(IllegalStateException("Topology unavailable"))
        ),
        5.seconds
      )
    check(base + "/lichess?appName=puzzle")
    check(base + "/other")
    intercept[IllegalStateException](check("mongodb://127.0.0.1:27018/lichess"))

  if sys.env.contains("LIXIANGQI_PUZZLE_ATTEMPT_TEST_URI") then
    test("replica-set transactions roll back partial writes and replay the original acknowledged delta"):
      given Executor = scala.concurrent.ExecutionContext.global
      def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)
      val driver = new AsyncDriver()
      val connection = waitFor(driver.connect(sys.env("LIXIANGQI_PUZZLE_ATTEMPT_TEST_URI")))
      val db = waitFor(
        connection.database("puzzle_delivery_test_" + java.util.UUID.randomUUID().toString.replace("-", ""))
      )
      def collection(name: String) = new AsyncColl(CollName(name), () => fuccess(db.collection[Coll](name)))
      val puzzles = collection("puzzles")
      val accounts = collection("accounts")
      val receipts = collection("receipts")
      val id = PuzzleId("abcde")
      val user = UserId("puzzle-test")
      val system = org.apache.pekko.actor.ActorSystem("puzzle-delivery-test")
      given Scheduler = system.scheduler
      def service = new PuzzleMobileAttempts(receipts, puzzles)
      try
        // Different seed lists consult the replica set's advertised member identities.
        waitFor(
          PuzzleMobileAttempts.checkStores(List("mongodb://127.0.0.1/one", "mongodb://localhost/two"))(
            fuccess(List(db, db))
          )
        )
        waitFor(puzzles(_.insert.one($doc("_id" -> id, Puzzle.BSONFields.plays -> 0))))
        waitFor(accounts(_.insert.one($doc("_id" -> user, "rating" -> 1500))))
        waitFor(receipts(_.create()))
        def deliver(fail: Boolean) = service.deliver(Some(user), id, token): tx =>
          for
            _ <- tx.collection[Coll](accounts.name.value).update.one($id(user), $inc("rating" -> 12))
            _ <- if fail then fufail[Unit](IllegalStateException("failure after first write")) else funit
            _ <- tx
              .collection[Coll](puzzles.name.value)
              .update
              .one($id(id), $inc(Puzzle.BSONFields.plays -> 1))
          yield Some((PuzzleWin(true), 12, ()))
        intercept[IllegalStateException](waitFor(deliver(true)))
        assertEquals(waitFor(accounts(_.primitiveOne[Int]($id(user), "rating"))), Some(1500))
        assertEquals(waitFor(receipts(_.countSel($empty))), 0)
        val acks = waitFor(Future.sequence(List.fill(3)(deliver(false)))).flatten
        assertEquals(acks.count(_._2.isDefined), 1)
        assert(acks.forall(_._1.diff == 12))
        assertEquals(waitFor(accounts(_.primitiveOne[Int]($id(user), "rating"))), Some(1512))
        assertEquals(waitFor(puzzles(_.primitiveOne[Int]($id(id), Puzzle.BSONFields.plays))), Some(1))
        val guests = waitFor(Future.sequence(List.fill(3)(service.guest(id, token, PuzzleWin(true)))))
        assertEquals(guests, List(true, true, true))
        assert(waitFor(service.guest(id, token, PuzzleWin(false))))
        assertEquals(waitFor(puzzles(_.primitiveOne[Int]($id(id), Puzzle.BSONFields.plays))), Some(2))
        val count = waitFor(receipts(_.countSel($empty)))
        assert(!waitFor(service.guest(PuzzleId("gone1"), token, PuzzleWin(true))))
        assertEquals(waitFor(receipts(_.countSel($empty))), count)

        // A practice submission can write only the receipt. Let a second service commit
        // the same key after the first has observed a miss, before its insert.
        val first = service
        val second = service
        val practiceToken = token.reverse
        val winner = PuzzleMobileAttempts.Acknowledgement(PuzzleWin(true), 0)
        val calls = new java.util.concurrent.atomic.AtomicInteger()
        val pending = first.deliver(Some(user), id, practiceToken): _ =>
          assertEquals(calls.incrementAndGet(), 1)
          val committed = second.deliver(Some(user), id, practiceToken): _ =>
            assertEquals(calls.incrementAndGet(), 2)
            fuccess(Some((winner.win, winner.diff, "second")))
          committed.map: result =>
            assertEquals(result, Some((winner, Some("second"))))
            Some((PuzzleWin(false), -7, "first"))
        assertEquals(waitFor(pending), Some((winner, None)))
        assertEquals(calls.get(), 2)
        assertEquals(waitFor(receipts(_.countSel($empty))), count + 1)
      finally
        try waitFor(db.drop())
        finally
          try waitFor(driver.close())
          finally waitFor(system.terminate())
