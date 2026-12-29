package lila.notify

import reactivemongo.api.AsyncDriver
import scala.concurrent.Await

import lila.core.notify.{ NotificationContent, UnreadCount }
import lila.db.dsl.*

class MessageAlertScopeTest extends munit.FunSuite:
  private given Executor = scala.concurrent.ExecutionContext.global
  private val alice = UserId("alice")
  private val bob = UserId("bob")
  private val chen = UserId("chen")
  private def await[A](f: Fu[A]): A = Await.result(f, 30.seconds)

  private def withRepo(check: NotificationRepo => Unit): Unit =
    val uri = sys.env.get("LIXIANGQI_MSG_TEST_URI")
    assume(uri.isDefined)
    val driver = new AsyncDriver()
    try
      val connection = await(driver.connect(uri.get))
      val db = await(
        connection.database("alert_scope_" + java.util.UUID.randomUUID().toString.replace("-", ""))
      )
      try check(NotificationRepo(NotifyColls(db.collection("notify"), db.collection("notify_pref"))))
      finally await(db.drop())
    finally await(driver.close())

  test("only a recent unread alert in the same direct conversation or group suppresses another bell"):
    withRepo: repo =>
      def recent(to: UserId, from: UserId, thread: Option[String] = None) =
        await(repo.hasRecentPrivateMessageFrom(to, from, thread))
      def note(from: UserId, thread: Option[String] = None) =
        Notification.make(bob, NotificationContent.PrivateMessage(from, "Review this game", thread))
      val group = Some("~study")
      await(repo.insert(note(alice, group)))
      assert(recent(bob, alice, group))
      assert(recent(bob, chen, group))
      assert(!recent(bob, alice, Some("~league")))
      assert(!recent(chen, alice, group))
      assert(!recent(bob, alice))

      await(repo.insert(note(alice)))
      assert(recent(bob, alice))
      assert(!recent(bob, chen))
      assert(!recent(alice, bob))
      await(repo.markAllRead(bob))
      assert(!recent(bob, alice))
      assert(!recent(bob, chen, group))
      await(repo.insert(note(alice).copy(createdAt = nowInstant.minusDays(2))))
      assert(recent(bob, alice))
      await(repo.markAllRead(bob))
      assert(!recent(bob, alice))
      await(repo.insert(note(chen).copy(createdAt = nowInstant.minusDays(4))))
      assert(!recent(bob, chen))
      assertEquals(await(repo.expireAndCount(bob)), UnreadCount(1))

  test("expiration and acknowledgement update only the recipient and preserve notification history"):
    withRepo: repo =>
      def stream(to: UserId) = Notification.make(to, NotificationContent.StreamStart(chen, "Chen"))
      val expired = stream(alice).copy(expiresAt = Some(nowInstant.minusSeconds(60)))
      val current = stream(alice).copy(expiresAt = Some(nowInstant.plusSeconds(3600)))
      val direct = Notification.make(alice, NotificationContent.PrivateMessage(chen, "Your move"))
      val other = stream(bob)
      await(repo.insertMany(List(expired, current, direct, other)))
      assertEquals(await(repo.expireAndCount(alice)), UnreadCount(2))
      assertEquals(await(repo.expireAndCount(alice)), UnreadCount(2))
      def has(to: UserId, note: Notification, read: Boolean) =
        await(repo.exists(to, $id(note.id.value) ++ $doc("read" -> read)))
      assert(has(alice, expired, true))
      assert(has(alice, current, false))
      assert(has(alice, direct, false))
      assertEquals(await(repo.remove(alice, $id(other.id.value))), 0)
      await(repo.markAllRead(List(alice, chen)))
      assertEquals(await(repo.expireAndCount(alice)), UnreadCount(0))
      assert(has(alice, current, true))
      assert(has(alice, direct, true))
      assert(has(bob, other, false))
      assertEquals(await(repo.expireAndCount(bob)), UnreadCount(1))
