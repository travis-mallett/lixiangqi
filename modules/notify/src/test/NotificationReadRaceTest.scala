package lila.notify

import java.util.concurrent.{ ConcurrentLinkedQueue, LinkedBlockingQueue, TimeUnit }
import java.util.concurrent.atomic.AtomicReference
import org.apache.pekko.actor.ActorSystem
import reactivemongo.api.AsyncDriver
import scala.concurrent.{ Await, ExecutionContext, Promise }
import scala.jdk.CollectionConverters.*

import lila.common.Bus
import lila.core.config.CollName
import lila.core.msg.{ GetMessagePreviews, MessagePreviews }
import lila.core.notify.NotificationContent.PrivateMessage
import lila.core.notify.NotifyAllows
import lila.core.socket.{ IsOnline, SendTo, SendTos }

class NotificationReadRaceTest extends munit.FunSuite:
  test("a completed batch must not zero newer unread messages or acknowledge an unrelated batch member"):
    val uri = sys.env.get("LIXIANGQI_MSG_TEST_URI")
    assume(uri.isDefined)
    given Executor = ExecutionContext.global
    val system = ActorSystem("f24-read-race")
    given Scheduler = system.scheduler
    given play.api.Mode = play.api.Mode.Test
    def done[A](f: Fu[A]): A = Await.result(f, 10.seconds)
    val driver = new AsyncDriver()
    val dbName = "f24_read_race_" + java.util.UUID.randomUUID().toString.replace("-", "")
    val db = lila.db.Db("f24-read-race", uri.get.stripSuffix("/") + "/" + dbName, driver)
    val armed = new AtomicReference[Option[Promise[Runnable]]](None)
    val apiExecutor = new scala.concurrent.ExecutionContextExecutor:
      def execute(r: Runnable): Unit =
        armed.getAndSet(None) match
          case Some(held) => held.success(r)
          case None => synchronized(ExecutionContext.parasitic.execute(r))
      def reportFailure(t: Throwable): Unit = ExecutionContext.global.reportFailure(t)
    def holdCompletion(write: => Funit): () => Unit =
      val held = Promise[Runnable]()
      armed.set(Some(held))
      val result = write
      val resume = done(held.future)
      assert(!result.isCompleted)
      () =>
        ExecutionContext.global.execute(resume)
        done(result)
    val a = UserId("f24alreadyunread")
    val b = UserId("f24noread")
    val c = UserId("f24control")
    val events = new ConcurrentLinkedQueue[SendTos]
    val pages = new LinkedBlockingQueue[SendTo]
    val online = Bus.sub[SendTo](e =>
      if (e.message \ "t").asOpt[String].contains("notifications") then pages.add(e)
      ()
    )
    def nextPage(): (UserId, Int) =
      val sent = Option(pages.poll(10, TimeUnit.SECONDS)).getOrElse(fail("missing notification page"))
      sent.userId -> (sent.message \ "d" \ "unread").as[Int]
    val listener = Bus.sub[SendTos](e =>
      events.add(e)
      ()
    )
    try
      val colls = new NotifyColls(db(CollName("notify")), db(CollName("notify_pref")))
      try
        // Database operations and the cache use the default executor. Only NotifyApi's
        // first completion after arming is delayed. No sleeps or mocked repository.
        val repo = new NotificationRepo(colls)
        val cache = lila.memo.CacheApi()
        final class Preview:
          val captured = Promise[Unit]()
          val release = Promise[MessagePreviews]()
        val gate = new AtomicReference[Option[Preview]](None)
        def pausePreview() =
          val preview = new Preview
          gate.set(Some(preview))
          preview
        val previews = GetMessagePreviews: (_, _, _) =>
          gate.getAndSet(None) match
            case Some(preview) =>
              preview.captured.success(())
              preview.release.future
            case None => fuccess(MessagePreviews.All)
        val json = new JSONHandlers(lila.core.LightUser.GetterSync(_ => None))
        val offline = UserId("f24offline")
        val api =
          new NotifyApi(json, repo, colls, null, cache, MaxPerPage(7), previews, IsOnline(_ != offline))(using
            apiExecutor
          )
        def insert(to: UserId, from: String): Unit =
          done(api.insertNotification(Notification.make(to, PrivateMessage(UserId(from), "hello"))))
        def count(id: UserId) = done(api.unreadCount(id)).value
        def stored(id: UserId) = done(repo.expireAndCount(id)).value
        insert(a, "f24first")
        insert(c, "f24first")
        assertEquals(List(a, b, c).map(count), List(1, 0, 1))
        assertEquals(List(nextPage(), nextPage()).toSet, Set(a -> 1, c -> 1))
        val finishRead = holdCompletion(api.markAllRead(List(a, b, c)))
        assertEquals(List(a, b, c).map(stored), List(0, 0, 0))
        // The database read update has finished. Two newer alerts now commit.
        insert(a, "f24second")
        insert(b, "f24second")
        assertEquals(List(a, b, c).map(stored), List(1, 1, 0))
        finishRead()
        val zeroed = events.iterator.asScala
          .filter(e => (e.message \ "t").asOpt[String].contains("notificationsRead"))
          .flatMap(_.userIds)
          .toSet
        val reconnect = List(a, b, c).map(count)
        val page = done(api.getNotificationsAndCount(a, 1))
        assertEquals(List(a, b, c).map(stored), List(1, 1, 0))
        assert(page.pager.currentPageResults.count(n => !n.read.value) == 1)
        assertEquals(reconnect, List(1, 1, 0))
        assertEquals(page.unread.value, 1)
        assertEquals(zeroed, Set(c))
        assertEquals(List(nextPage(), nextPage()).toSet, Set(a -> 1, b -> 1))

        // Reverse the completion order. The insert is committed but its usual
        // increment is still queued when the read consumes the new row.
        events.clear()
        assert(pages.isEmpty)
        val recipients = List(a, c).map(NotifyAllows(_, Allows.all))
        val finishInsert = holdCompletion(api.bellMany(recipients, PrivateMessage(UserId("f24third"), "hi")))
        assertEquals(stored(a), 2)
        done(api.markAllRead(List(a)))
        assertEquals(stored(a), 0)
        val oldZero = pausePreview()
        finishInsert()
        done(oldZero.captured.future)
        assertEquals(List(a, b, c).map(count), List(0, 1, 1))
        assert(pages.isEmpty)
        val increments = events.iterator.asScala
          .filter(e => (e.message \ "d" \ "incrementUnread").asOpt[Boolean].contains(true))
          .flatMap(_.userIds)
          .toSet
        assertEquals(increments, Set(c))

        // A new broadcast supersedes a zero page held at preview lookup.
        // The test executor runs the released preview callbacks inline.
        events.clear()
        done(api.bellMany(recipients.take(1), PrivateMessage(UserId("f24fourth"), "hi")))
        assertEquals(nextPage(), a -> 1)
        oldZero.release.success(MessagePreviews.All)
        assert(pages.isEmpty)
        assert(events.isEmpty)
        done(api.markAllRead(List(a)))

        // Even a no-op read can have an insert between commit and completion.
        assert(pages.isEmpty)
        events.clear()
        val finishEmpty = holdCompletion(api.markAllRead(List(a)))
        insert(a, "f24fourth")
        val oldOne = pausePreview()
        finishEmpty()
        done(oldOne.captured.future)
        assertEquals(count(a), 1)
        assert(pages.isEmpty)
        assert(events.isEmpty)
        done(api.markAllRead(List(a)))
        assertEquals(count(a), 0)
        assertEquals(nextPage(), a -> 0)
        oldOne.release.success(MessagePreviews.All)
        assert(pages.isEmpty)

        // Ordinary single sends use the same supersession path. A failed preview
        // lookup must still deliver the correct count without exposing private text.
        val oldSingle = pausePreview()
        insert(a, "f24fifth")
        done(oldSingle.captured.future)
        insert(a, "f24sixth")
        assertEquals(nextPage(), a -> 2)
        oldSingle.release.success(MessagePreviews.All)
        assert(pages.isEmpty)
        val failed = pausePreview()
        insert(offline, "f24seventh")
        assert(!failed.captured.isCompleted)
        insert(a, "f24eighth")
        done(failed.captured.future)
        apiExecutor.synchronized(failed.release.failure(new RuntimeException("preview unavailable")))
        val redacted = Option(pages.poll()).getOrElse(fail("missing count after preview denial"))
        assertEquals((redacted.message \ "d" \ "unread").as[Int], 3)
        val contents =
          (redacted.message \ "d" \ "pager" \ "currentPageResults").as[List[play.api.libs.json.JsObject]]
        assert(contents.nonEmpty && contents.forall(note => (note \ "content" \ "text").as[String].isEmpty))
        assert(
          done(api.getNotificationsAndCount(a, 1)).pager.currentPageResults
            .exists(_.content == PrivateMessage(UserId("f24eighth"), "hello"))
        )
        events.clear()
        done(api.bellMany(recipients.take(1), PrivateMessage(UserId("f24ninth"), "hi")))
        assertEquals(events.iterator.asScala.map(_.userIds).toList, List(Set(a)))
        assert(pages.isEmpty)
      finally done(colls.notif.db.drop())
    finally
      Bus.unsub(online)
      Bus.unsub(listener)
      try done(driver.close())
      finally done(system.terminate())
