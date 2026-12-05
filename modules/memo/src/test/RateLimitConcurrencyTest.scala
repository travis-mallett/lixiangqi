package lila.memo

import scala.concurrent.Await

class RateLimitConcurrencyTest extends munit.FunSuite:
  test("parallel requests charge exactly one bucket per accepted operation"):
    given Executor = scala.concurrent.ExecutionContext.global
    given lila.core.config.RateLimit = lila.core.config.RateLimit.Yes
    val limit = RateLimit[String](8, 1.minute, "test.parallel.quota", log = false)
    val accepted =
      Await.result(Future.traverse((1 to 64).toList)(_ => Future(limit("owner", false)(true))), 5.seconds)
    assertEquals(accepted.count(identity), 8)
    assertEquals(limit.status("owner").used, 8)
