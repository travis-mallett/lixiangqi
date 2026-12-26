package lila.web

import play.api.libs.typedmap.TypedMap
import play.api.mvc.Headers
import play.api.mvc.request.{ RemoteConnection, RequestFactory, RequestTarget }
import lila.core.security.IsProxy
import lila.core.user.{ Count, KidMode, Plan, UserEnabled }
import lila.core.userId.UserName

class AccountLimitTest extends munit.FunSuite:
  private given Executor = scala.concurrent.ExecutionContext.parasitic
  private given lila.core.config.RateLimit = lila.core.config.RateLimit.Yes

  private def member(id: String) = Me(
    User(
      id = UserId(id),
      username = UserName(id),
      count = Count(0, 0, 0, 0, 0),
      enabled = UserEnabled.Yes,
      roles = Nil,
      playTime = None,
      createdAt = nowInstant,
      seenAt = None,
      kid = KidMode.No,
      lang = None,
      plan = Plan(0, false, false, None),
      hasEmail = false
    )
  )

  private def request(ip: String) = RequestFactory.plain.createRequestHeader(
    RemoteConnection(ip, false, None),
    "GET",
    RequestTarget("/@/user", "/@/user", Map.empty),
    "HTTP/1.1",
    Headers(),
    TypedMap.empty
  )

  test("profile limits follow the account while anonymous requests keep their own proxy guard"):
    val limits = new Limiters
    val alice = Some(member("alice"))
    val first = request("192.0.2.1")
    val second = request("192.0.2.2")
    val allowed = fuccess(true)
    val limited = fuccess(false)
    def check(viewer: Option[Me], proxy: IsProxy, req: play.api.mvc.RequestHeader) =
      limits.enumeration.userProfile(limited)(allowed)(using proxy, req, viewer)
    (1 to 30).foreach: _ =>
      assert(check(alice, IsProxy.empty, first) eq allowed)
    assert(check(alice, IsProxy.server, second) eq limited)
    assert(check(Some(member("bob")), IsProxy.server, second) eq allowed)
    (1 to 60).foreach: _ =>
      assert(check(None, IsProxy.server, second) eq allowed)
    assert(check(None, IsProxy.server, second) eq limited)
    assert(check(None, IsProxy.empty, first) eq allowed)

  test("the kick allowance is shared by one leader and independent of other leaders"):
    val limits = new Limiters
    (1 to 10).foreach: _ =>
      assert(limits.teamKick(UserId("alice"), false)(true))
    assert(!limits.teamKick(UserId("alice"), false)(true))
    assert(limits.teamKick(UserId("bob"), false)(true))
    assert(limits.teamKick(UserId("alice"), false, cost = 0)(true))
