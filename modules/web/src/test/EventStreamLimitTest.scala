package lila.web

final class EventStreamLimitTest extends munit.FunSuite:
  private given Executor = scala.concurrent.ExecutionContext.global
  private given lila.core.config.RateLimit = lila.core.config.RateLimit.Yes

  test("stream reconnects share one allowance per account"):
    val limits = new Limiters
    def connect(user: String) = limits.eventStream(UserId(user), false)(true)
    (1 to 30).foreach(_ => assert(connect("alice")))
    assert(!connect("alice"))
    assert(connect("bob"))
