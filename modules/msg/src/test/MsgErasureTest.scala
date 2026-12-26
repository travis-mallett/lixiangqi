package lila.msg

import scala.concurrent.Await
import reactivemongo.api.AsyncDriver
import lila.db.dsl.{ *, given }

class MsgErasureTest extends munit.FunSuite:
  import BsonHandlers.given
  test("erase private copies and detach the account without changing peer history or its audience"):
    assume(sys.env.contains("LIXIANGQI_MSG_TEST_URI"))
    given Executor = scala.concurrent.ExecutionContext.global
    def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)
    val system = org.apache.pekko.actor.ActorSystem("message-erasure-test")
    given org.apache.pekko.stream.Materializer = org.apache.pekko.stream.Materializer(system)
    val driver = new AsyncDriver()
    try
      val connection = waitFor(driver.connect(sys.env("LIXIANGQI_MSG_TEST_URI")))
      val db =
        waitFor(connection.database("erasure_test_" + java.util.UUID.randomUUID().toString.replace("-", "")))
      val messages = db.collection[Coll]("msg_msg")
      val threads = db.collection[Coll]("msg_thread")
      val groups = db.collection[Coll]("msg_group")
      val org = db.collection[Coll]("msg_organization")
      val erase = MsgErasure(messages, threads, groups, org)
      val a = UserId("alice")
      val b = UserId("bob")
      val now = java.time.Instant.parse("2026-11-14T12:00:00Z")
      val tid = MsgThread.id(a, b)
      val authored = Msg(
        "first",
        a,
        now,
        "first",
        history = List(Msg.Version("old", now)),
        attachments = List("mine"),
        pinnedAt = Some(now)
      )
      val peer = Msg(
        "peer",
        b,
        now,
        "other",
        reply = Some(Msg.Quote("first", a, "first")),
        reactions = List(Msg.Reaction(a, "one"), Msg.Reaction(b, "two")),
        attachments = List("peer")
      )
      val audience = List(a, b)
      try
        waitFor(messages.insert.one(BsonHandlers.writeMsg(authored, tid)))
        waitFor(messages.insert.one(BsonHandlers.writeMsg(peer, tid)))
        waitFor(
          messages.insert.one(
            BsonHandlers.writeMsg(authored.copy(id = "group"), MsgThread.Id("~room")) ++ $doc(
              "audience" -> audience
            )
          )
        )
        val direct = MsgThread.make(a, b, authored, Some(b), Some(authored.asLast))
        waitFor(
          threads.insert.one(
            threadHandler.writeTry(direct).get ++ $doc(
              "preview" -> $doc("alice" -> peer.asLast, "bob" -> authored.asLast)
            )
          )
        )
        def room(id: String, users: List[UserId]) =
          $id(id) ++ $doc(
            "users" -> users,
            "admins" -> users.take(1),
            "previews" -> $doc("bob" -> authored.asLast),
            "requests" -> List(a),
            "suspended" -> $doc("alice" -> $doc("member" -> 1))
          )
        waitFor(groups.insert.one(room("~room", audience)))
        waitFor(
          groups.insert.one(
            $id("~left") ++ $doc(
              "users" -> List(b),
              "admins" -> List(b),
              "previews" -> $doc("bob" -> authored.asLast)
            )
          )
        )
        waitFor(org.insert.one($id("a") ++ $doc("owner" -> a)))
        waitFor(org.insert.one($id("b") ++ $doc("owner" -> b)))
        waitFor(erase(a))
        waitFor(erase(a))
        for mid <- List("first", "group") do
          val m = waitFor(messages.byId[Msg](mid)).get
          assertEquals(m.text, "")
          assert(m.deletedAt.isDefined && m.history.isEmpty && m.attachments.isEmpty && m.pinnedAt.isEmpty)
        val saved = waitFor(messages.byId[Msg]("other")).get
        assertEquals(saved.text, peer.text)
        assertEquals(saved.attachments, peer.attachments)
        assertEquals(saved.reactions, peer.reactions.tail)
        assertEquals(saved.reply, None)
        assertEquals(
          waitFor(messages.byId[Bdoc]("group")).get.getAsOpt[List[UserId]]("audience"),
          Some(audience)
        )
        val thread = waitFor(threads.byId[MsgThread](tid)).get
        assert(thread.delBy(a) && !thread.delBy(b))
        assert(!thread.preview.contains(a.value))
        assert(
          List(thread.lastMsg, thread.maskWith.get, thread.visibleLast(b)).forall(m =>
            m.text.isEmpty && m.deleted && m.read
          )
        )
        for id <- List("~room", "~left") do
          val doc = waitFor(groups.byId[Bdoc](id)).get
          for field <- List("users", "admins") do
            assertEquals(doc.getAsOpt[List[UserId]](field), Some(List(b)))
          assertEquals(doc.child("previews").flatMap(_.child("bob")).flatMap(_.string("text")), Some(""))
          assert(!doc.child("suspended").exists(_.contains("alice")))
        assertEquals(waitFor(org.countSel($empty)), 1)
        assert(waitFor(org.exists($id("b"))))
      finally waitFor(db.drop())
    finally
      waitFor(driver.close())
      waitFor(system.terminate())
