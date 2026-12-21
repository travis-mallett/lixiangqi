package lila.security

import scala.concurrent.{ Await, Future }
import reactivemongo.api.AsyncDriver
import lila.core.config.Secret
import lila.db.dsl.{ *, given }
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
        await(coll.insert.one($doc("_id" -> id, "email" -> first.value, "mustConfirmEmail" -> nowInstant)))
        await(repo.startEmailCorrection(id, first, "proof"))
        assert(!await(repo.correctEmail(id, first, second, "stale")))
        assertEquals(await(repo.setEmailConfirmed(id, Some(second))), None)
        assert(await(repo.saveLoginLink(id, first, "initial")))
        assert(await(repo.correctEmail(id, first, second, "proof")))
        assert(!await(repo.checkLoginLink(id, "initial", consume = true)))
        assert(!await(repo.correctEmail(id, second, first, "proof")))
        assertEquals(await(repo.setEmailConfirmed(id, Some(first))), None)
        assertEquals(await(repo.setEmailConfirmed(id, Some(second))), Some(second))
        assert(!await(repo.saveLoginLink(id, first, "stale")))
        assert(await(repo.saveLoginLink(id, second, "old")))
        assert(await(repo.saveLoginLink(id, second, "current")))
        assert(!await(repo.checkLoginLink(id, "old", consume = true)))
        assert(await(repo.checkLoginLink(id, "current", consume = false)))
        val results = await(Future.sequence(List.fill(8)(repo.checkLoginLink(id, "current", consume = true))))
        assertEquals(results.count(identity), 1)
        assert(!await(repo.checkLoginLink(id, "current", consume = false)))
      finally await(db.drop())
    finally await(driver.close())
