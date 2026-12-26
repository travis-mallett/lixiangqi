package lila.web

import lila.core.net.IpAddress

final class ApiUsersLimitTest extends munit.FunSuite:
  private given Executor = scala.concurrent.ExecutionContext.global
  private given lila.core.config.RateLimit = lila.core.config.RateLimit.Yes

  private val first = IpAddress.unchecked("192.0.2.1")
  private val second = IpAddress.unchecked("192.0.2.2")
  private val account = Some(UserId("alice"))

  test("bulk lookups share a signed-in budget across addresses"):
    val limits = new Limiters
    assert(limits.apiUsers(first, account, false, 1000)(true))
    assert(limits.apiUsers(second, account, false, 1000)(true))
    assert(!limits.apiUsers(first, account, false, 1)(fail("over-budget lookup ran")))
    assert(limits.apiUsers(first, Some(UserId("bob")), false, 1)(true))

  test("anonymous and signed-in lookups share only the address budget"):
    val limits = new Limiters
    assert(limits.apiUsers(first, None, false, 2000)(true))
    assert(!limits.apiUsers(first, account, false, 1)(true))
    assert(limits.apiUsers(second, None, false, 1)(true))
    assert(limits.apiUsers(second, account, false, 1)(true))
