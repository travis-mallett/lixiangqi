package lila.web

import java.util.concurrent.atomic.AtomicLong
import scala.concurrent.{ Await, ExecutionContext, Future }
import com.github.benmanes.caffeine.cache.Ticker
import lila.core.net.IpAddress

class ConcurrencyLimitTest extends munit.FunSuite:
  test("simultaneous admissions cannot exceed the limit, and a permit only releases itself"):
    given Executor = ExecutionContext.global
    val store = ConcurrencyLimit.Storage[String](1.hour, 3, identity)
    val contenders = Future.traverse((1 to 32).toList)(_ => Future(store.acquire("user")))
    val admitted = Await.result(contenders, 5.seconds).flatten
    assertEquals(admitted.size, 3)
    admitted.head.release()
    assert(store.acquire("user").isDefined)
    admitted.head.release()
    assert(store.acquire("user").isEmpty)

  test("unmaterialized reservations expire without releasing a long-lived stream"):
    val now = AtomicLong(0)
    val ticker: Ticker = () => now.get()
    val store = ConcurrencyLimit.Storage[String](1.minute, 2, identity, ticker)
    val active = store.acquire("user").get
    val abandoned = store.acquire("user").get
    assert(active.activate())
    now.set(2.minutes.toNanos)
    val replacement = store.acquire("user").get
    assert(!abandoned.activate())
    abandoned.release()
    assert(store.acquire("user").isEmpty)
    replacement.release()
    active.release()
    assert(store.acquire("user").isDefined)

  test("a failure preparing a download releases the caller reservation"):
    given Executor = ExecutionContext.global
    val store = ConcurrencyLimit.Storage[String](1.hour, 1, identity)
    val permit = store.acquire("user").get
    intercept[IllegalStateException]:
      permit.run[String](throw IllegalStateException("stream unavailable"))(_ => play.api.mvc.Results.Ok)
    assert(store.acquire("user").isDefined)

  test("queued recap requests can wait twice per user without blocking other users"):
    given Executor = ExecutionContext.parasitic
    given lila.core.config.RateLimit = lila.core.config.RateLimit.Yes
    val limits = new Limiters
    val limit = limits.recapAwaitConcurrency
    val firstDone = scala.concurrent.Promise[Boolean]()
    val othersDone = scala.concurrent.Promise[Boolean]()
    val user = UserId("recap")
    val first = limit(user, fuccess(false))(firstDone.future)
    val second = limit(user, fuccess(false))(othersDone.future)
    assert(!Await.result(limit(user, fuccess(false))(fail("third wait started")), 5.seconds))
    assert(Await.result(limit(UserId("another"), fuccess(false))(fuccess(true)), 5.seconds))
    firstDone.success(true)
    assert(Await.result(first, 5.seconds))
    val replacement = limit(user, fuccess(false))(othersDone.future)
    assert(!Await.result(limit(user, fuccess(false))(fail("only one slot was released")), 5.seconds))
    othersDone.success(true)
    assert(Await.result(second, 5.seconds) && Await.result(replacement, 5.seconds))
    assert(Await.result(limit(user, fuccess(false))(fuccess(true)), 5.seconds))

  test("downloads use the authenticated account across networks and isolate shared school addresses"):
    import ConcurrencyLimit.AuthOrIp
    val first = IpAddress.unchecked("192.0.2.1")
    val second = IpAddress.unchecked("192.0.2.2")
    val alice = Some(UserId("alice"))
    val bob = Some(UserId("bob"))
    val store = ConcurrencyLimit.Storage[AuthOrIp](1.hour, 2, _.toString)
    val active = store.acquire(AuthOrIp(alice, first)).get
    assert(active.activate())
    assert(store.acquire(AuthOrIp(alice, second)).isDefined)
    assert(store.acquire(AuthOrIp(alice, first)).isEmpty)
    assert(store.acquire(AuthOrIp(alice, second)).isEmpty)
    assert(store.acquire(AuthOrIp(bob, first)).isDefined)
    assert(store.acquire(AuthOrIp(None, first)).isDefined)
    assert(store.acquire(AuthOrIp(None, first)).isDefined)
    assert(store.acquire(AuthOrIp(None, first)).isEmpty)
    assert(store.acquire(AuthOrIp(None, second)).isDefined)
    active.release()
    assert(store.acquire(AuthOrIp(alice, second)).isDefined)

  test("the mobile self-export allowance shares the same account slots"):
    import ConcurrencyLimit.AuthOrIp
    val user = AuthOrIp(Some(UserId("alice")), fail("authenticated keys do not depend on IP"))
    val store = ConcurrencyLimit.Storage[AuthOrIp](1.hour, 3, _.toString)
    val first = store.acquire(user, cap = 2).get
    assert(store.acquire(user, cap = 2).isDefined)
    assert(store.acquire(user, cap = 2).isEmpty)
    assert(store.acquire(user, cap = 3).isDefined)
    assert(store.acquire(user, cap = 4).isEmpty)
    first.release()
    assert(store.acquire(user, cap = 2).isEmpty)
    assert(store.acquire(user, cap = 3).isDefined)
