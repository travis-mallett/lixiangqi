package lila.msg

import java.util.concurrent.ConcurrentLinkedQueue
import org.apache.pekko.actor.ActorSystem
import reactivemongo.api.AsyncDriver
import scala.concurrent.Await
import scala.jdk.CollectionConverters.*

import lila.common.Bus
import lila.core.config.{ CollName, RateLimit }
import lila.core.misc.clas.ClasBus
import lila.core.msg.MessagePreviews
import lila.core.notify.{ NotificationContent, NotifyApi }
import lila.core.socket.{ IsOnline, SendTo, SendTos }
import lila.core.user.{ Count, KidMode, Plan, UserEnabled }
import lila.db.dsl.{ *, given }

class MessageDeliveryTest extends munit.FunSuite:
  test("pending deliveries, previews and public updates respect current classroom access"):
    val uri = sys.env.get("LIXIANGQI_MSG_TEST_URI")
    assume(uri.isDefined)
    given Executor = scala.concurrent.ExecutionContext.global
    val system = ActorSystem("message-delivery-test")
    given Scheduler = system.scheduler
    given org.apache.pekko.stream.Materializer =
      org.apache.pekko.stream.SystemMaterializer(system).materializer
    given RateLimit = RateLimit.No
    given play.api.Mode = play.api.Mode.Test
    def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)
    val driver = new AsyncDriver()
    val dbName = "delivery_test_" + java.util.UUID.randomUUID().toString.replace("-", "")
    val db = lila.db.Db("delivery-test", uri.get.stripSuffix("/") + "/" + dbName, driver)
    val colls = MsgColls(db)
    val users = db(CollName("user4"))
    val pupil = UserId("pupil")
    val teacher = UserId("teacher")
    val peer = UserId("peer")
    val watcher = UserId("observer")
    val other = UserId("secondpeer")
    val remote = UserId("remoteauthor")
    val disabled = UserId("disabled")
    val direct = new ConcurrentLinkedQueue[SendTo]
    val updates = new ConcurrentLinkedQueue[SendTos]
    val alerts = new ConcurrentLinkedQueue[NotificationContent]
    val enrollment = new java.util.concurrent.atomic.AtomicBoolean(true)
    // Recovery starts before the classroom membership filters are warm.
    val cached = new java.util.concurrent.atomic.AtomicBoolean(false)
    val lookups = new java.util.concurrent.atomic.AtomicInteger()
    val clas = Bus.sub[ClasBus]:
      case ClasBus.IsTeacherOf(t, s, result) => result.success(cached.get() && t == teacher && s == pupil)
      case ClasBus.CheckActiveEnrollment(t, s, result) =>
        lookups.incrementAndGet()
        result.success(enrollment.get() && t == teacher && s == pupil)
      case _ => ()
    val one = Bus.sub[SendTo](event =>
      direct.add(event); ()
    )
    val many = Bus.sub[SendTos](event =>
      updates.add(event); ()
    )
    try
      val contacts = ContactApi(users)
      // Exercise the same recovery entry points as the scheduler. No posting, moderation
      // or media providers are needed to deliver these queued plain-text messages.
      val security = MsgSecurity(
        colls,
        contacts,
        prefApi = null,
        userApi = null,
        userCache = null,
        relationApi = null,
        reportApi = null,
        spam = null,
        textAnalyser = null
      )
      val json = MsgJson(null, IsOnline(_ => true), null)
      val org = MsgOrganization(colls)
      val notices = new NotifyApi(null):
        def notifyOne[U: UserIdOf](to: U, content: NotificationContent) =
          alerts.add(content)
          funit
        def notifyMany(ids: Iterable[UserId], content: NotificationContent) = fail("unexpected batch")
        def markRead(to: UserId, selector: Bdoc) = fail("unexpected read")
        def remove(to: UserId, selector: Bdoc) = fail("unexpected removal")
        def removeMessage(tid: String, mid: String) = fail("unexpected removal")
        def removeMissingMessageAlerts(user: UserId, messages: Coll) = fail("unexpected cleanup")
      val notifier = MsgNotify(colls, org, contacts, security, notices)
      val api = MsgApi(
        colls,
        contacts,
        userApi = null,
        userRepo = null,
        prefApi = null,
        lightUserApi = null,
        relationApi = null,
        json = json,
        notifier = notifier,
        media = null,
        security = security,
        shutupApi = null,
        attachments = null,
        ircApi = null
      )
      val room = GlobalChat(
        colls,
        json,
        org,
        groups = null,
        media = null,
        attachments = null,
        contacts = contacts,
        relations = null,
        notifyApi = notices,
        spam = null,
        shutupApi = null,
        cacheApi = new lila.memo.CacheApi
      )
      def account(id: UserId, kid: KidMode = KidMode.No) = Me(
        User(
          id = id,
          username = UserName(id.value),
          count = Count(0, 0, 0, 0, 0),
          enabled = UserEnabled.Yes,
          roles = Nil,
          playTime = None,
          title = None,
          createdAt = nowInstant,
          seenAt = None,
          kid = kid,
          lang = None,
          plan = Plan(0, false, false, None),
          hasEmail = false
        )
      )
      for id <- List(pupil, teacher, peer, other, watcher, remote, disabled, UserId.lichess) do
        waitFor(users.insert.one($id(id) ++ $doc("createdAt" -> nowInstant, "enabled" -> true)))
      room.watch(using account(pupil))
      room.watch(using account(watcher))
      val previous = Msg.make("Earlier public message", pupil, nowInstant).get
      waitFor(colls.msg.insert.one(BsonHandlers.writeMsg(previous, MsgThread.Id(GlobalChat.id))))
      def pending(from: UserId, to: UserId, text: String) =
        val msg = Msg.make(text, from, nowInstant).get
        waitFor(MsgStore(colls.msg, colls.thread).publishDirect(msg, to, multi = false, muted = false))
        msg
      val before = pending(peer, pupil, "Before switch")
      val reply = pending(pupil, other, "Earlier reply")
      val lesson = pending(teacher, pupil, "Lesson")
      val notice = pending(UserId.lichess, pupil, "System notice")
      val previewSenders = Set(peer, teacher, UserId.lichess)
      def previews(forceKid: Boolean) = waitFor(api.messagePreviews(pupil, previewSenders, forceKid))
      def checkPreviews(senders: Set[UserId]): Unit =
        for forced <- List(false, true) do assertEquals(previews(forced), MessagePreviews.DirectOnly(senders))
      assertEquals(previews(false), MessagePreviews.All)
      assertEquals(previews(true), MessagePreviews.DirectOnly(Set(UserId.lichess)))
      val normal = waitFor(api.pendingDelivery(using account(pupil)))
      assert((normal \\ "text").flatMap(_.asOpt[String]).contains(before.text))
      val empty = waitFor(api.pendingDelivery(using account(watcher)))
      assertEquals((empty \\ "id").size, 0)
      waitFor(users.update.one($id(pupil), $set("kid" -> true)))
      room.unwatch(pupil)
      waitFor(
        colls.thread.update
          .one($doc("notifyAt".$exists(true)), $set("notifyAt" -> nowInstant.minusSeconds(1)), multi = true)
      )
      val pendingPage = waitFor(api.pendingDelivery(using account(pupil, KidMode.Yes)))
      assertEquals((pendingPage \\ "id").flatMap(_.asOpt[String]).toSet, Set(before.id, lesson.id, notice.id))
      assertEquals((pendingPage \\ "text").flatMap(_.asOpt[String]).toSet, Set(lesson.text, notice.text))
      waitFor(api.recoverDispatch())
      waitFor(notifier.recoverPending())
      def sent(id: String) = direct.iterator.asScala.exists(_.message.toString.contains(id))
      assert(!sent(before.id) && !sent(reply.id))
      assert(sent(lesson.id) && sent(notice.id))
      assertEquals(
        alerts.iterator.asScala.collect { case NotificationContent.PrivateMessage(from, _, _, _, _) =>
          from
        }.toSet,
        Set(teacher, UserId.lichess)
      )
      assert(waitFor(colls.msg.exists($id(before.id) ++ $doc("text" -> before.text))))
      assert(!waitFor(colls.msg.exists($doc("dispatchAt".$exists(true)))))
      assert(!waitFor(colls.thread.exists($doc("notifyAt".$exists(true)))))
      val envelopes = waitFor(api.pendingDelivery(using account(pupil, KidMode.Yes)))
      assertEquals((envelopes \\ "id").flatMap(_.asOpt[String]).toSet, Set(lesson.id, notice.id))
      assertEquals((envelopes \\ "text").flatMap(_.asOpt[String]).toSet, Set(lesson.text, notice.text))
      def recipients(key: String, value: String): Set[UserId] =
        updates.iterator.asScala
          .filter(e => (e.message \ "d" \ "msg" \ key).asOpt[String].contains(value))
          .flatMap(_.userIds)
          .toSet
      def reactionAudience(message: Msg): Set[UserId] =
        waitFor(room.update(message.id, message.revision, "react", "👍", false, None)(using account(peer)))
        recipients("id", message.id)
      assertEquals(reactionAudience(previous), Set(watcher))

      // A remote mode switch doesn't unwatch locally. A pending request can also re-register a stale user.
      room.watch(using account(remote))
      room.watch(using account(disabled))
      val watched = Msg.make("Earlier watched post", remote, nowInstant).get
      waitFor(colls.msg.insert.one(BsonHandlers.writeMsg(watched, MsgThread.Id(GlobalChat.id))))
      waitFor(users.update.one($id(remote), $set("kid" -> true)))
      waitFor(users.update.one($id(disabled), $set("enabled" -> false)))
      room.watch(using account(pupil))
      assertEquals(reactionAudience(watched), Set(watcher))
      // Adults still receive changes to their own older posts when they aren't watching the room.
      val oldAdult = Msg.make("Old note", other, nowInstant).get
      waitFor(colls.msg.insert.one(BsonHandlers.writeMsg(oldAdult, MsgThread.Id(GlobalChat.id))))
      assertEquals(reactionAudience(oldAdult), Set(watcher, other))
      waitFor(room.welcome(account(other)))
      assertEquals(recipients("welcomeUser", other.value), Set(watcher, UserId.lichess))
      checkPreviews(Set(teacher, UserId.lichess))
      def checkBoth(expected: Boolean): Unit =
        assertEquals(waitFor(security.may.deliver(pupil, teacher)), expected)
        assertEquals(waitFor(security.may.deliver(teacher, pupil)), expected)
      checkBoth(true)
      cached.set(true)
      checkBoth(true)
      enrollment.set(false)
      checkPreviews(Set(UserId.lichess))
      checkBoth(false)
      cached.set(false)
      enrollment.set(true)
      checkBoth(true)
      val prior = lookups.get()
      waitFor(users.update.one($id(pupil), $set("enabled" -> false)))
      checkBoth(false)
      checkPreviews(Set(UserId.lichess))
      assert(waitFor(security.may.deliver(peer, watcher)))
      assertEquals(lookups.get(), prior)
    finally
      Bus.unsub(clas)
      Bus.unsub(one)
      Bus.unsub(many)
      try waitFor(colls.msg.db.drop())
      finally
        try waitFor(driver.close())
        finally waitFor(system.terminate())
