package lila.web

class BroadcastPushLimitTest extends munit.FunSuite:
  private given Executor = scala.concurrent.ExecutionContext.parasitic
  private given lila.core.config.RateLimit = lila.core.config.RateLimit.Yes

  test("the push allowance follows the contributor across all broadcasts"):
    val limits = new Limiters
    def exhaust(name: String, broadcaster: Boolean, allowance: Int) =
      val id = UserId(name)
      (1 to allowance).foreach: _ =>
        assert(limits.relayPush(id, broadcaster, false)(true))
      assert(!limits.relayPush(id, broadcaster, false)(fail("denied import ran")))
    exhaust("author", false, 120)
    exhaust("broadcaster", true, 360)
    assert(limits.relayPush(UserId("other"), false, false)(true))
