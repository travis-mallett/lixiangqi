package lila.security

import org.apache.pekko.actor.ActorSystem
import play.api.libs.typedmap.TypedMap
import play.api.mvc.Headers
import play.api.mvc.request.{ RemoteConnection, RequestFactory, RequestTarget }
import scala.concurrent.Future

import lila.core.config.{ RateLimit, Secret }
import lila.core.email.UserIdOrEmail
import lila.core.security.ClearPassword
import lila.user.TotpToken

class StepUpAuthTest extends TwoFactorFixture:
  import StepUpAuth.{ MobileAction, Scope }

  private val system = ActorSystem("account-confirmation")
  private given Scheduler = system.scheduler
  private given play.api.Mode = play.api.Mode.Test
  private given RateLimit = RateLimit.Yes
  private val grants = StepUpAuth(lila.memo.CacheApi())
  private val token = Scope.Web("/account/oauth/token/create")

  override def afterAll(): Unit =
    waitFor(system.terminate())
    ()

  private def request(bearer: Option[String] = None) =
    val path = "/account/kid"
    RequestFactory.plain.createRequestHeader(
      RemoteConnection("127.0.0.1", false, None),
      "POST",
      RequestTarget(path, path, Map("v" -> Seq("false"))),
      "HTTP/1.1",
      Headers(bearer.toList.map(value => "Authorization" -> s"Bearer $value")*),
      TypedMap.empty
    )

  test("sign-in cannot substitute for the password on account forms"):
    fixture(): (_, _, user) =>
      val candidate = LoginCandidate(user, _.value == "correct", isBlanked = false)
      def check(p: String) = SecurityForm.checkPassword(candidate, p)(fail("unexpected provider lookup"))
      assert(!check(""))
      assert(!check("wrong"))
      assert(check("correct"))
      val external = candidate.copy(isBlanked = true)
      val kid = Scope.Web("/account/kid")
      def provider(scope: Scope) = grants.access(browser, user, scope, providerOnly = true, spend = true)
      assert(!SecurityForm.checkPassword(external, "")(provider(kid)))
      grants.issue(browser, user, kid, provider = true)
      assert(!provider(Scope.Web("/account/delete")))
      assert(SecurityForm.checkPassword(external, "")(provider(kid)))
      assert(!provider(kid))

  test("the account hashing budget stops repeated attempts by account and IP"):
    val secret = Secret(java.util.Base64.getEncoder.encodeToString(Array.fill(32)(1.toByte)))
    val hasher = PasswordHasher(secret, 2)
    val req = request()
    def attempt(id: String, cost: Int) = waitFor:
      hasher.rateLimit(fuccess(429), RateLimit.Yes, cost)(UserIdOrEmail(id), req)(_ => fuccess(400))
    (1 to 20).foreach(_ => assertEquals(attempt("alice", 1), 400))
    assertEquals(attempt("alice", 1), 429)
    assertEquals(attempt("bob", 280), 400)
    assertEquals(attempt("carol", 1), 429)

  test("token creation requires its own proof and only one concurrent submit can spend it"):
    fixture(): (users, totp, user) =>
      def spend(binding: String, current: User) = grants.access(binding, current, token, false, true)
      assert(!spend(browser, user))
      grants.issue(browser, user, Scope.Web("/account/passwd"), provider = false)
      assert(!spend(browser, user))
      grants.issue(browser, user, token, provider = false)
      val (enrolled, _, _) = enroll(users, totp, user)
      assert(!spend(browser, enrolled))
      grants.issue(browser, enrolled, token, provider = false)
      assert(!spend("different-session", enrolled))
      assert(!spend(browser, enrolled.copy(id = UserId("different"))))
      assert(grants.access(browser, enrolled, token, false, false))
      val results = waitFor(Future.sequence(List.fill(12)(Future(spend(browser, enrolled)))))
      assertEquals(results.count(identity), 1)
      assert(!spend(browser, enrolled))

  test("enrolled accounts must supply a fresh code for each sensitive action"):
    fixture(): (users, totp, user) =>
      val (enrolled, codes, _) = enroll(users, totp, user)
      val candidate = LoginCandidate(enrolled, _.value == "current", isBlanked = false)
      List("email", "kid", "delete", "close", "oauth/token/create")
        .zip(codes)
        .foreach: (action, code) =>
          def confirm(value: String) = waitFor(
            candidate.authenticate(PasswordAndToken(ClearPassword("current"), Some(TotpToken(value))), totp)
          ).success
          if action != "oauth/token/create" then assert(!confirm(""), action)
          else
            assert(
              !waitFor(candidate.authenticate(PasswordAndToken(ClearPassword("current"), None), totp)).success
            )
          assert(confirm(code), action)
          if action == "oauth/token/create" then assert(!confirm(code), action)

  test("installed clients can read sessions before and after their one authorized write"):
    fixture(): (_, _, user) =>
      given play.api.mvc.RequestHeader = request(Some("first"))
      grants.confirmMobile(user)
      assert(!grants.mobile(user, MobileAction.Sessions)(using request(Some("other"))))
      assert(grants.mobile(user, MobileAction.Sessions))
      assert(!grants.mobile(user, MobileAction.Change("email"), spend = true))
      assert(grants.mobile(user, MobileAction.Sessions, spend = true))
      assert(grants.mobile(user, MobileAction.Sessions))
      assert(!grants.mobile(user, MobileAction.Sessions, spend = true))
      assert(!grants.mobileConfirmed(user))
      grants.confirmMobile(user)
      assert(grants.mobile(user, MobileAction.Enroll))
      assert(!grants.mobile(user, MobileAction.Change("password"), spend = true))
      assert(grants.mobile(user, MobileAction.Enroll, spend = true))
      grants.confirmMobile(user)
      assert(grants.mobile(user, MobileAction.Change("email"), spend = true))
      assert(!grants.mobile(user, MobileAction.Change("email"), spend = true))
