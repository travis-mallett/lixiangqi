package lila.api

import play.api.i18n.Lang
import play.api.libs.json.Json
import play.api.libs.typedmap.TypedMap
import play.api.mvc.Headers
import play.api.mvc.request.{ RemoteConnection, RequestFactory, RequestTarget }

import lila.core.user.{ Count, KidMode, Me, Plan, User, UserEnabled }
import lila.core.userId.{ UserId, UserName }
import lila.oauth.{ OAuthScope, TokenScopes }
import lila.pref.Pref

class LoginContextTest extends munit.FunSuite:
  private val user = User(
    id = UserId("scopeuser"),
    username = UserName("ScopeUser"),
    count = Count(0, 0, 0, 0, 0),
    enabled = UserEnabled.Yes,
    roles = Nil,
    playTime = None,
    createdAt = java.time.Instant.EPOCH,
    seenAt = None,
    kid = KidMode.No,
    lang = None,
    plan = Plan(0, active = false, lifetime = false, since = None),
    hasEmail = false
  )

  private val web = LoginContext(Some(Me(user)), false, None, None)
  private def token(scopes: OAuthScope*) =
    LoginContext(Some(Me(user)), false, None, Some(TokenScopes(scopes.toList)))

  test("access to hidden team members uses team read permission"):
    assert(web.fullAuthOrScope(_.Team.Read))
    assert(token(OAuthScope.Web.Mobile).fullAuthOrScope(_.Team.Read))
    assert(token(OAuthScope.Team.Read).fullAuthOrScope(_.Team.Read))
    assert(!token(OAuthScope.Follow.Read).fullAuthOrScope(_.Team.Read))
    assert(!token().fullAuthOrScope(_.Team.Read))
    assert(!LoginContext.anon.fullAuthOrScope(_.Team.Read))

  test("private game export data requires a full login"):
    assertEquals(web.fullAuthMe, web.me)
    assertEquals(token(OAuthScope.Web.Mobile).fullAuthMe, web.me)
    assertEquals(token(OAuthScope.Follow.Read).fullAuthMe, None)
    assertEquals(token().fullAuthMe, None)
    assertEquals(LoginContext.anon.fullAuthMe, None)

  test("following information requires a full login or follow read permission"):
    assert(web.fullAuthOrScope(_.Follow.Read))
    assert(token(OAuthScope.Web.Mobile).fullAuthOrScope(_.Follow.Read))
    assert(token(OAuthScope.Follow.Read).fullAuthOrScope(_.Follow.Read))
    assert(!token(OAuthScope.Follow.Write).fullAuthOrScope(_.Follow.Read))
    assert(!token().fullAuthOrScope(_.Follow.Read))
    assert(!LoginContext.anon.fullAuthOrScope(_.Follow.Read))
    val noUser = LoginContext(None, false, None, Some(TokenScopes(List(OAuthScope.Web.Mobile))))
    assert(!noUser.fullAuthOrScope(_.Follow.Read))

  test("Kids gameplay credentials enforce Kid Mode on reads and writes for an adult account"):
    val path = "/api/three-kingdoms/game/chatgame/chat"
    val request = RequestFactory.plain.createRequestHeader(
      RemoteConnection("127.0.0.1", false, None),
      "GET",
      RequestTarget(path, path, Map.empty),
      "HTTP/1.1",
      Headers(),
      TypedMap.empty
    )
    val post = request.withMethod("POST").withBody(Json.obj("text" -> "hello"))
    val adult = token(OAuthScope.Mobile.Play)
    val child = token(OAuthScope.Mobile.Play, OAuthScope.Kid.Enable)
    for (login, expected) <- List(adult -> KidMode.No, child -> KidMode.Yes) do
      assertEquals(Context(request, Lang("en"), login, Pref.default).kid, expected)
      assertEquals(BodyContext(post, Lang("en"), login, Pref.default).kid, expected)
