package lila.report

import scala.concurrent.Await
import reactivemongo.api.AsyncDriver

import lila.db.dsl.{ *, given }

class ReportFeedbackTest extends munit.FunSuite:
  if sys.env.contains("LIXIANGQI_PUBLICATION_TEST_URI") then
    test("spontaneous inquiries do not count as reports, including in a mixed report"):
      given Executor = scala.concurrent.ExecutionContext.global
      def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)
      val driver = new AsyncDriver()
      val connection = waitFor(driver.connect(sys.env("LIXIANGQI_PUBLICATION_TEST_URI")))
      val db =
        waitFor(connection.database("report_test_" + java.util.UUID.randomUUID().toString.replace("-", "")))
      val coll: Coll = db.collection("report")
      try
        def atom(by: String, text: String, days: Int = 0) =
          $doc("by" -> by, "text" -> text, "at" -> nowInstant.minusDays(days))
        def add(user: String, room: Room, atoms: Bdoc*) =
          waitFor(coll.insert.one($doc("user" -> user, "room" -> room.key, "atoms" -> atoms.toList)))
        add("player", Room.Other, atom("mod", Report.spontaneousText), atom("reporter", "Spam"))
        add("player", Room.Other, atom("secondmod", Report.spontaneousText))
        add("player", Room.Cheat, atom("reporter", "Suspicious play"), atom("lichess", "System"))
        add("player", Room.Comm, atom("other", Report.spontaneousText))
        add("player", Room.Other, atom("old", "Old report", 9))
        add("elsewhere", Room.Other, atom("unrelated", "Other report"))
        val reporters = waitFor(ReportApi.recentReportersOf(coll, UserId("player")))
        assertEquals(reporters.map(_.value).sorted, List("other", "reporter"))
      finally
        waitFor(db.drop())
        waitFor(driver.close())
