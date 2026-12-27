package lila.security

import play.api.libs.typedmap.TypedMap
import play.api.mvc.{ Headers, Session }
import play.api.mvc.request.{ Cell, RemoteConnection, RequestAttrKey, RequestFactory, RequestTarget }
import scala.concurrent.{ Await, Future }
import reactivemongo.api.AsyncDriver
import lila.core.config.Secret
import lila.db.dsl.Coll
import lila.user.UserRepo

class AccountProofTest extends munit.FunSuite:
  private given Executor = scala.concurrent.ExecutionContext.global
  private def await[A](future: Fu[A]): A = Await.result(future, 45.seconds)
  private val secret = Secret("local-cookie-test")
  private val id = UserId("signup")

  test("captcha proof binds the username and password independently"):
    val proof = TurnstileCookie.binding(secret, "name", "suffix")
    assertNotEquals(proof, TurnstileCookie.binding(secret, "names", "uffix"))
    assertNotEquals(proof, TurnstileCookie.binding(Secret("other"), "name", "suffix"))

  test("login links are unique and previewing one preserves its original credential"):
    val links = LoginToken.tokener(secret)
    val token = await(links.make(id))
    assertNotEquals(token, await(links.make(id)))
    assertEquals(await(links.read(token)), Some(id))
    assertEquals(await(links.read(token)), Some(id))
    assertEquals(await(LoginToken.tokener(Secret("other")).read(token)), None)

  test("pending email correction and single-use login credentials are matched atomically"):
    val uri = sys.env.get("LIXIANGQI_IN_PLAY_TEST_URI")
    assume(uri.isDefined)
    val driver = AsyncDriver()
    try
      val db = await(
        driver
          .connect(uri.get)
          .flatMap(_.database("proof_" + java.util.UUID.randomUUID().toString.replace("-", "")))
      )
      try
        val coll = db.collection[Coll]("users")
        val repo = UserRepo(coll)
        val first = EmailAddress("first@example.org")
        val second = EmailAddress("second@example.org")
        val user =
          await(repo.create(UserName("signup"), None, first, blind = false, mustConfirmEmail = true)).get
        val path = "/contact/email-confirm/help"
        val request = RequestFactory.plain
          .createRequestHeader(
            RemoteConnection("192.0.2.1", true, None),
            "GET",
            RequestTarget(path, path, Map("username" -> Seq("signup"))),
            "HTTP/1.1",
            Headers(),
            TypedMap.empty
          )
          .addAttr(
            RequestAttrKey.Session,
            Cell(
              Session(Map(EmailConfirm.cookie.name -> s"signup:${first.value}", "signupProof" -> "example"))
            )
          )
        val proof = EmailConfirm.cookie.proof(request).get
        def help = await(EmailConfirm.Help.getStatus(repo, UserStr("signup"), request))
        assertEquals(help, EmailConfirm.Help.Status.Instructions)
        await(repo.startEmailCorrection(id, first, proof))
        assertEquals(
          help,
          EmailConfirm.Help.Status.EmailSent(
            user.username,
            first,
            EmailAddress(s"signup.${EmailConfirm.creationMillis(user)}@verify.lixiangqi.org")
          )
        )
        assertEquals(await(repo.pendingSignup(id, first, "wrong")), None)
        assertEquals(await(repo.pendingSignup(id, second, proof)), None)
        assertEquals(await(repo.pendingSignup(UserId("another"), first, proof)), None)
        assert(!await(repo.correctEmail(id, first, second, "stale")))
        assertEquals(await(repo.setEmailConfirmed(id, Some(second))), None)
        assert(await(repo.saveLoginLink(id, first, "initial")))
        assert(await(repo.correctEmail(id, first, second, proof)))
        assertEquals(help, EmailConfirm.Help.Status.Instructions)
        assertEquals(await(repo.pendingSignup(id, second, proof)), None)
        assert(!await(repo.consumeLoginLink(user, "initial")))
        assert(!await(repo.correctEmail(id, second, first, proof)))
        assertEquals(await(repo.setEmailConfirmed(id, Some(first))), None)
        await(repo.startEmailCorrection(id, second, "fresh"))
        assertEquals(await(repo.pendingSignup(id, second, "fresh")).map(_.id), Some(id))
        assertEquals(await(repo.setEmailConfirmed(id, Some(second))), Some(second))
        assertEquals(await(repo.pendingSignup(id, second, "fresh")), None)
        assert(!await(repo.saveLoginLink(id, first, "stale")))
        assert(await(repo.saveLoginLink(id, second, "old")))
        assert(await(repo.saveLoginLink(id, second, "current")))
        assert(!await(repo.consumeLoginLink(user, "old")))
        assert(await(repo.loginLinkUser(id, "current")).isDefined)
        val results = await(Future.sequence(List.fill(8)(repo.consumeLoginLink(user, "current"))))
        assertEquals(results.count(identity), 1)
        assertEquals(await(repo.loginLinkUser(id, "current")), None)
      finally await(db.drop())
    finally await(driver.close())
