package lila.security

import java.util.Base64
import scala.concurrent.Future
import lila.core.config.{ RateLimit, Secret }
import lila.core.security.ClearPassword
import lila.db.dsl.{ *, given }
import lila.user.{ TotpToken, UserRepo }

class AccountRecoveryTest extends TwoFactorFixture:
  import AccountRecovery.Result.*
  private given RateLimit = RateLimit.No
  private val email = EmailAddress("alice@example.org")
  private val next = EmailAddress("new@example.org")
  private val wrong = TotpToken("invalid")
  private val password = ClearPassword("temporary test credential")
  private def service(users: UserRepo, verifier: TotpVerifier) =
    val secret = Secret(Base64.getEncoder.encodeToString(Array.fill(32)(1.toByte)))
    AccountRecovery(users, verifier, Authenticator(PasswordHasher(secret, 2), users))

  test("moderator sign-in links survive four mistakes, then accept one confirmation"):
    fixture(): (users, verifier, user) =>
      val recovery = service(users, verifier)
      waitFor(users.coll.update.one($id(user.id), $set("roles" -> List("ROLE_ADMIN"))))
      val (admin, codes, _) = enroll(users, verifier, user)
      assert(admin.roles.nonEmpty)
      assert(waitFor(users.saveLoginLink(admin.id, email, "current")))
      (1 to 4).foreach: _ =>
        assertEquals(waitFor(recovery.login(admin, "current", wrong)), Challenge(true))
        assert(waitFor(users.loginLinkUser(admin.id, "current")).isDefined)
      assertEquals(waitFor(recovery.login(admin, "current", TotpToken(codes.head))), Confirmed(admin))
      assertEquals(waitFor(users.loginLinkUser(admin.id, "current")), None)

  test("five concurrent failures retire just the matching link"):
    fixture(): (users, verifier, user) =>
      val recovery = service(users, verifier)
      val (active, _, _) = enroll(users, verifier, user)
      assert(waitFor(users.saveLoginLink(user.id, email, "first")))
      val results = waitFor(Future.sequence(List.fill(5)(recovery.login(active, "first", wrong))))
      assertEquals(results.count(_ == Challenge(true)), 4)
      assertEquals(results.count(_ == Expired), 1)
      assertEquals(waitFor(users.loginLinkUser(user.id, "first")), None)
      assert(waitFor(users.saveLoginLink(user.id, email, "second")))
      assert(!waitFor(users.retryLoginLink(active, "first")))
      assert(waitFor(users.loginLinkUser(user.id, "second")).isDefined)

  test("reset and email confirmation require fresh proof and retain the enrolled authenticator"):
    fixture(): (users, verifier, user) =>
      val recovery = service(users, verifier)
      val (active, codes, _) = enroll(users, verifier, user)
      val hash = waitFor(users.getPasswordHash(user.id))
      assertEquals(waitFor(recovery.reset(active, password, wrong)), Challenge(true))
      assertEquals(waitFor(users.getPasswordHash(user.id)), hash)
      assertEquals(waitFor(recovery.reset(active, password, TotpToken(codes.head))), Confirmed(active))
      assertNotEquals(waitFor(users.getPasswordHash(user.id)), hash)
      assertEquals(waitFor(recovery.changeEmail(active, next, None)), Challenge(false))
      assertEquals(waitFor(recovery.changeEmail(active, next, Some(TotpToken(codes.head)))), Challenge(true))
      assertEquals(waitFor(users.email(user.id)), Some(email))
      assert(
        waitFor(recovery.changeEmail(active, next, Some(TotpToken(codes(1))))).isInstanceOf[Confirmed[?]]
      )
      assertEquals(waitFor(users.email(user.id)), Some(next))
      assertEquals(
        waitFor(users.byId(user.id)).get.totpSecret.map(_.secret.toList),
        active.totpSecret.map(_.secret.toList)
      )

  test("reopening with two factors waits for confirmation before restoring access"):
    fixture(): (users, verifier, user) =>
      val recovery = service(users, verifier)
      val (_, codes, _) = enroll(users, verifier, user)
      waitFor(users.coll.update.one($id(user.id), $set("enabled" -> false)))
      val closed = waitFor(users.disabledById(user.id)).get
      assertEquals(waitFor(recovery.reopen(closed, None)), Challenge(false))
      assertEquals(waitFor(recovery.appeal(closed, None)), Challenge(false))
      assertEquals(waitFor(recovery.reopen(closed, Some(wrong))), Challenge(true))
      assert(waitFor(users.disabledById(user.id)).isDefined)
      assertEquals(waitFor(recovery.reopen(closed, Some(TotpToken(codes.head)))), Confirmed(closed))
      assert(waitFor(users.enabledById(user.id)).isDefined)

  test("ordinary email proofs keep their existing flow and cannot cross a change of enrollment"):
    fixture(): (users, verifier, user) =>
      val recovery = service(users, verifier)
      assert(waitFor(users.saveLoginLink(user.id, email, "ordinary")))
      assertEquals(waitFor(recovery.login(user, "ordinary", TotpToken(""))), Confirmed(user))
      assertEquals(waitFor(recovery.reset(user, password, TotpToken(""))), Confirmed(user))
      assert(waitFor(users.saveLoginLink(user.id, email, "stale")))
      enroll(users, verifier, user)
      assertEquals(waitFor(recovery.login(user, "stale", TotpToken(""))), Expired)
      assertEquals(waitFor(recovery.reset(user, password, TotpToken(""))), Expired)
      assertEquals(waitFor(recovery.changeEmail(user, next, None)), Expired)
      assertEquals(waitFor(users.email(user.id)), Some(email))
