package lila.security

import scala.concurrent.Await
import org.apache.pekko.actor.ActorSystem
import reactivemongo.api.AsyncDriver

import lila.core.id.SessionId
import lila.core.security.WebSessionEviction
import lila.db.dsl.{ *, given }

class SessionRevocationTest extends munit.FunSuite:
  test("session revocations evict matching warm caches across stores and preserve other sessions"):
    val uri = sys.env.get("LIXIANGQI_IN_PLAY_TEST_URI")
    assume(uri.isDefined)
    given Executor = scala.concurrent.ExecutionContext.global
    given system: ActorSystem = ActorSystem("session-revocation-test")
    given Scheduler = system.scheduler
    given play.api.Mode = play.api.Mode.Test
    def await[A](future: Fu[A]): A = Await.result(future, 45.seconds)
    val driver = AsyncDriver()
    try
      val db = await(
        driver
          .connect(uri.get)
          .flatMap(_.database("session_revocation_" + java.util.UUID.randomUUID().toString.replace("-", "")))
      )
      try
        val coll = db.collection[Coll]("sessions")
        val alice = UserId("alice")
        val bob = UserId("bob")
        val first = SessionId("first-session-fixture")
        val second = SessionId("second-session-fixture")
        val third = SessionId("third-session-fixture")
        val other = SessionId("other-session-fixture")
        val peer =
          SessionStore(coll, lila.memo.CacheApi(), _ => fail("remote evictions must not rebroadcast"))
        val events = scala.collection.mutable.ListBuffer.empty[WebSessionEviction]
        val origin = SessionStore(
          coll,
          lila.memo.CacheApi(),
          target =>
            events += target
            peer.invalidate(target)
        )
        def warm(id: SessionId, owner: UserId): Unit =
          await(coll.insert.one($doc("_id" -> id, "user" -> owner, "up" -> true, "date" -> nowInstant)))
          List(origin, peer).foreach(store =>
            assertEquals(await(store.authInfo(id)).map(_.user), Some(owner))
          )
        val owner = UserId("shared-network")
        val browsers = Set(SessionId("profile-one"), SessionId("profile-two"))
        browsers.foreach: id =>
          await(
            coll.insert.one(
              $doc(
                "_id" -> id,
                "user" -> owner,
                "up" -> true,
                "ip" -> "192.0.2.1",
                "ua" -> "Shared browser",
                "date" -> nowInstant
              )
            )
          )
        (1 to 2).foreach: _ =>
          assertEquals(await(origin.openSessions(owner, 50)).map(_.id).toSet, browsers)
        browsers.foreach(id => assertEquals(await(origin.authInfo(id)).map(_.user), Some(owner)))
        assert(events.isEmpty)
        val audit = SessionId("TOK-fixture")
        await(coll.insert.one($doc("_id" -> audit, "user" -> alice, "up" -> true, "date" -> nowInstant)))
        List(origin, peer).foreach: store =>
          assertEquals(await(store.authInfo(audit)), None)
        val old = SessionId("older-browser")
        val past = nowInstant.minusDays(650)
        await(coll.insert.one($doc("_id" -> old, "user" -> alice, "up" -> true, "date" -> past)))
        val competing = List(origin.authInfo(old), peer.authInfo(old)).map(f => await(f).get)
        assertEquals(competing.distinct.size, 1)
        val info = competing.head
        assert(info.session.createdAt.isAfter(past))
        assertEquals(info.session.createdAt, info.session.lastSeen)
        assert(await(origin.accept(old, info, staff = true)))

        def dated(key: String, age: Int, idle: Int) =
          val id = SessionId(key)
          await(
            coll.insert.one(
              $doc(
                "_id" -> id,
                "user" -> alice,
                "up" -> true,
                "date" -> nowInstant.minusDays(idle),
                "createdAt" -> nowInstant.minusDays(age)
              )
            )
          )
          id
        val sliding = dated("sliding", 50, 2)
        val current = await(origin.authInfo(sliding)).get
        assert(await(origin.accept(sliding, current, staff = true)))
        val updated = await(origin.authInfo(sliding)).get
        assertEquals(updated.session.createdAt, current.session.createdAt)
        assert(updated.session.lastSeen.isAfter(current.session.lastSeen))
        await(coll.update.one($id(sliding), $set("up" -> false)))
        assert(!await(peer.accept(sliding, current, staff = true)))
        List(dated("staff-idle", 40, 31), dated("staff-limit", 61, 0)).foreach: id =>
          val expired = await(origin.authInfo(id)).get
          assert(!await(origin.accept(id, expired, staff = true)))
          assertEquals(await(peer.authInfo(id)), Some(expired))
        List(dated("idle", 75, 61), dated("limit", 91, 0)).foreach: id =>
          assertEquals(await(origin.authInfo(id)), None)

        warm(first, alice)
        warm(second, alice)
        warm(third, alice)
        warm(other, bob)

        await(origin.closeUserAndSessionId(bob, first))
        assert(events.isEmpty)
        assert(await(peer.authInfo(first)).isDefined)
        await(origin.closeUserAndSessionId(alice, first))
        assert(events.toList match
          case List(WebSessionEviction.Session(digest)) =>
            digest == "d614cef8767293f65583649bbcc28a2920d128344546d949c74c99ae3bd20096"
          case _ => false)
        List(origin, peer).foreach(store => assert(await(store.authInfo(first)).isEmpty))
        assert(await(peer.authInfo(second)).isDefined)
        await(origin.closeUserExceptSessionId(alice, second))
        assert(await(peer.authInfo(third)).isEmpty)
        assert(await(peer.authInfo(second)).isDefined)
        await(origin.closeAllSessionsOf(alice))
        assert(await(peer.authInfo(second)).isEmpty)
        assert(await(peer.authInfo(other)).isDefined)
        await(origin.deleteAllSessionsOf(bob))
        assert(await(peer.authInfo(other)).isEmpty)
        assertEquals(
          events.toList.drop(1),
          List(
            WebSessionEviction
              .Owner(alice, Some("f84ac97414f679fa9e3d7f1f2dc65c22778e0e9720d170ec64be5a11fe26de9c")),
            WebSessionEviction.Owner(alice, None),
            WebSessionEviction.Owner(bob, None)
          )
        )
      finally await(db.drop())
    finally
      try await(driver.close())
      finally await(system.terminate())
