package lila.web

import lila.core.net.IpAddress

class BroadcastReadLimitTest extends munit.FunSuite:
  private given Executor = scala.concurrent.ExecutionContext.parasitic
  private given lila.core.config.RateLimit = lila.core.config.RateLimit.Yes
  private val first = IpAddress.unchecked("192.0.2.1")
  private val second = IpAddress.unchecked("192.0.2.2")

  test("a denied round or tournament read does not start work"):
    val limits = new BroadcastReadLimit
    val alice = Some(UserId("alice"))
    (1 to 30).foreach: _ =>
      assert(limits(first, None, false)(true))
    assert(!limits(first, None, false)(fail("over-budget lookup ran")))
    assert(limits(second, None, false)(true))
    (1 to 120).foreach: _ =>
      assert(limits(first, alice, false)(true))
    assert(!limits(second, alice, false)(fail("over-budget lookup ran")))
    assert(limits(first, Some(UserId("bob")), false)(true))
