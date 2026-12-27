package lila.puzzle

import scala.concurrent.Await
import reactivemongo.api.AsyncDriver

import lila.core.config.CollName
import lila.db.AsyncColl
import lila.db.dsl.{ *, given }

class PuzzleReportTest extends munit.FunSuite:
  if sys.env.contains("LIXIANGQI_PUBLICATION_TEST_URI") then
    test("only the first report of an existing puzzle without a known issue notifies moderators"):
      given Executor = scala.concurrent.ExecutionContext.global
      def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)
      val driver = new AsyncDriver()
      val connection = waitFor(driver.connect(sys.env("LIXIANGQI_PUBLICATION_TEST_URI")))
      val db =
        waitFor(connection.database("puzzle_report_" + java.util.UUID.randomUUID().toString.replace("-", "")))
      val coll: Coll = db.collection("puzzle")
      try
        val reports = new PuzzleReports(new AsyncColl(CollName("puzzle"), () => fuccess(coll)))
        def notifyFor(id: String) = waitFor(reports.shouldNotify(PuzzleId(id)))
        waitFor(coll.insert.one($doc("_id" -> "Live1")))
        waitFor(coll.insert.one($doc("_id" -> "Flag1", "issue" -> "Incorrect solution")))
        waitFor(coll.insert.one($doc("_id" -> "Old01", "retired" -> true)))
        assert(notifyFor("Live1"))
        assert(!notifyFor("Live1"))
        assert(!notifyFor("Flag1"))
        assert(!notifyFor("Gone1"))
        // An ignored submission must not use up the first real notification.
        waitFor(coll.insert.one($doc("_id" -> "Gone1")))
        assert(notifyFor("Gone1"))
        assert(notifyFor("Old01"))
      finally
        waitFor(db.drop())
        waitFor(driver.close())
