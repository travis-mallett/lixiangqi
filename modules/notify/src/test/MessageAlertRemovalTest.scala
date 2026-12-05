package lila.notify

import scala.concurrent.Await
import reactivemongo.api.AsyncDriver

import lila.db.dsl.{ *, given }

class MessageAlertRemovalTest extends munit.FunSuite:
  test("moderation removes stale alerts in both direct directions and retains alerts for later sends"):
    assume(sys.env.contains("LIXIANGQI_MSG_TEST_URI"))
    given Executor = scala.concurrent.ExecutionContext.global
    def await[A](f: Fu[A]) = Await.result(f, 30.seconds)
    val driver = new AsyncDriver()
    val conn = await(driver.connect(sys.env("LIXIANGQI_MSG_TEST_URI")))
    val db = await(conn.database("alert_removal_" + java.util.UUID.randomUUID().toString.replace("-", "")))
    val notes: Coll = db.collection("notify")
    val messages: Coll = db.collection("msg_msg")
    val repo = NotificationRepo(NotifyColls(notes, db.collection("notify_pref")))
    def note(id: String, from: String, to: String, mid: Option[String], group: Option[String] = None) =
      $id(id) ++ $doc(
        "notifies" -> to,
        "content" -> $doc("type" -> "privateMessage", "user" -> from, "messageId" -> mid, "thread" -> group)
      )
    try
      await(messages.insert.one($id("fresh-message")))
      val old = (1 to 101).map(i => note(s"old-$i", "alice", "bob", Some(s"removed-$i")))
      await(
        notes.insert.many(
          old ++ List(
            note("legacy", "bob", "alice", None),
            note("group", "alice", "carol", Some("missing"), Some("room")),
            note("fresh", "alice", "bob", Some("fresh-message")),
            note("incoming-group", "bob", "alice", Some("outside"), Some("room")),
            note("unrelated", "bob", "carol", None)
          )
        )
      )
      val refreshed = scala.collection.mutable.Set.empty[UserId]
      def repair() = await(repo.removeMissingMessageAlerts(UserId("alice"), messages)(u =>
        refreshed += u; ()
      ))
      repair()
      assertEquals(
        await(notes.distinctEasy[String, Set]("_id", $empty)),
        Set("fresh", "incoming-group", "unrelated")
      )
      assertEquals(refreshed.toSet, Set(UserId("alice"), UserId("bob"), UserId("carol")))
      refreshed.clear()
      repair()
      assert(refreshed.isEmpty)
    finally
      await(db.drop())
      await(driver.close())
