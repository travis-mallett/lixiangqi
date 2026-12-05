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
