package lila.web

import java.util.concurrent.atomic.AtomicLong
import scala.concurrent.{ Await, ExecutionContext, Future }
import com.github.benmanes.caffeine.cache.Ticker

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

  test("a failure preparing a jointly limited stream releases both reservations"):
    given Executor = ExecutionContext.global
    val ip = ConcurrencyLimit.Storage[String](1.hour, 1, identity)
    val user = ConcurrencyLimit.Storage[String](1.hour, 1, identity)
    val both = ip.acquire("ip").get.and(user.acquire("user").get)
    intercept[IllegalStateException]:
      both.run[String](throw IllegalStateException("stream unavailable"))(_ => play.api.mvc.Results.Ok)
    assert(ip.acquire("ip").isDefined)
    assert(user.acquire("user").isDefined)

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
