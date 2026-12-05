package lila.user

import scala.concurrent.Await
import reactivemongo.api.AsyncDriver
import lila.core.variantStats.{ Participant, Result }
import lila.db.dsl.{ *, given }
import lila.xiangqi.GameVariant

class VariantStatsPersistenceTest extends munit.FunSuite:
  override val munitTimeout = scala.concurrent.duration.Duration(120, "seconds")
  if sys.env.contains("LIXIANGQI_VARIANT_STATS_TEST_URI") then
    test("concurrent delivery, moderation replay and deletion commit durable consistent statistics"):
      given Executor = scala.concurrent.ExecutionContext.global
      val system = org.apache.pekko.actor.ActorSystem("variant-stats-test")
      given Scheduler = system.scheduler
      def waitFor[A](f: Fu[A]): A = Await.result(f, 60.seconds)
      val driver = new AsyncDriver()
      val name = "variant_stats_test_" + java.util.UUID.randomUUID().toString.replace("-", "")
      val base = sys.env("LIXIANGQI_VARIANT_STATS_TEST_URI").stripSuffix("/")
      val connection = waitFor(driver.connect(base))
      val db = waitFor(connection.database(name))
      val repo = UserRepo(db.collection("user4"))
      val service = VariantStatsApi(new lila.db.Db("variant-test", s"$base/$name", driver), repo)
      try
        val ids = List("alice", "bob", "carol").map: name =>
          waitFor(repo.create(UserName(name), None, EmailAddress(s"$name@example.org"), false, false)).get.id
        def result(id: String, opponent: UserId, day: Long) = Result(
          GameId(id),
          GameVariant.Manchu,
          java.time.Instant.ofEpochSecond(day),
          Vector(Participant(Some(ids.head), false, None, 1d), Participant(Some(opponent), false, None, 2d)),
          true,
          false,
          true,
          true,
          "friend"
        )
        val first = result("first001", ids(1), 1)
        waitFor(Future.sequence(List.fill(5)(service.record(first))))
        assertEquals(waitFor(service.of(ids.head)).head.estimate.games, 1)
        assertEquals(waitFor(service.of(ids.head)).head.human, 1)
        val second = result("second02", ids(2), 2)
        waitFor(service.record(second))
        waitFor(service.invalidate(ids(1)))
        val after = waitFor(service.of(ids.head)).head
        val expected = VariantStatsApi.settle(second, List(ids.head, ids(2)), Map.empty, ids.toSet).head
        assertEquals(after.estimate, expected.estimate)
        assertEquals(after.human, 2)
        waitFor(service.invalidate(ids(1)))
        assertEquals(waitFor(service.of(ids.head)).head, after)
        waitFor(service.invalidate(ids(1), deleted = true))
        assertEquals(waitFor(service.of(ids(1))), Nil)
        val ledger: Coll = db.collection("variant_result")
        val receipt = waitFor(ledger.byId[Bdoc](VariantStatsApi.resultKey(first))).get
        assertEquals(receipt.getAsOpt[Boolean]("eligible"), Some(false))
        assert(!VariantStatsApi.readResult(receipt).users.contains(ids(1)))
        assertEquals(waitFor(db.collection[Coll]("variant_invalidation").countSel($empty)), 0)
        waitFor(service.record(first))
        assertEquals(waitFor(service.of(ids.head)).head.human, 2)
      finally
        require(db.name.startsWith("variant_stats_test_"))
        waitFor(db.drop())
        waitFor(driver.close())
        waitFor(system.terminate())
