package lila.security

import java.util.Base64
import scala.concurrent.Future
import lila.core.config.{ RateLimit, Secret }
import lila.core.security.ClearPassword
import lila.db.dsl.{ *, given }
import lila.user.{ RecoveryProof, TotpToken, UserRepo }

class AccountRecoveryTest extends TwoFactorFixture:
  import AccountRecovery.Result.*
  private given RateLimit = RateLimit.No
  private val email = EmailAddress("alice@example.org")
  private val next = EmailAddress("new@example.org")
  private val wrong = TotpToken("invalid")
  private val digest = lila.common.CryptoHash.sha256("fixture")
  private val proof = RecoveryProof.Issued(digest)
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
      assert(waitFor(users.saveResetLink(user.id, email, digest)))
      assert(waitFor(users.saveChangeLink(user.id, digest)))
      assertEquals(waitFor(recovery.reset(active, password, wrong, proof)), Challenge(true))
      assertEquals(waitFor(users.getPasswordHash(user.id)), hash)
      assertEquals(waitFor(recovery.reset(active, password, TotpToken(codes.head), proof)), Confirmed(active))
      assertNotEquals(waitFor(users.getPasswordHash(user.id)), hash)
      assertEquals(waitFor(recovery.changeEmail(active, next, None, proof)), Challenge(false))
      assertEquals(
        waitFor(recovery.changeEmail(active, next, Some(TotpToken(codes.head)), proof)),
        Challenge(true)
      )
      assertEquals(waitFor(users.email(user.id)), Some(email))
      assert(
        waitFor(recovery.changeEmail(active, next, Some(TotpToken(codes(1))), proof))
          .isInstanceOf[Confirmed[?]]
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
      assert(waitFor(users.saveReopenLink(closed.id, email, digest)))
      assert(waitFor(users.saveResetLink(closed.id, email, digest)))
      assertEquals(waitFor(recovery.reopen(closed, None, proof)), Challenge(false))
      assertEquals(waitFor(recovery.appeal(closed, None, proof)), Challenge(false))
      assertEquals(waitFor(recovery.reopen(closed, Some(wrong), proof)), Challenge(true))
      assert(waitFor(users.disabledById(user.id)).isDefined)
      assertEquals(waitFor(recovery.reopen(closed, Some(TotpToken(codes.head)), proof)), Confirmed(closed))
      assert(waitFor(users.enabledById(user.id)).isDefined)

  test("ordinary email proofs keep their existing flow and cannot cross a change of enrollment"):
    fixture(): (users, verifier, user) =>
      val recovery = service(users, verifier)
      assert(waitFor(users.saveLoginLink(user.id, email, "ordinary")))
      assertEquals(waitFor(recovery.login(user, "ordinary", TotpToken(""))), Confirmed(user))
      assert(waitFor(users.saveResetLink(user.id, email, digest)))
      assertEquals(waitFor(recovery.reset(user, password, TotpToken(""), proof)), Confirmed(user))
      assert(waitFor(users.saveLoginLink(user.id, email, "stale")))
      assert(waitFor(users.saveResetLink(user.id, email, digest)))
      assert(waitFor(users.saveChangeLink(user.id, digest)))
      enroll(users, verifier, user)
      assertEquals(waitFor(recovery.login(user, "stale", TotpToken(""))), Expired)
      assertEquals(waitFor(recovery.reset(user, password, TotpToken(""), proof)), Expired)
      assertEquals(waitFor(recovery.changeEmail(user, next, None, proof)), Expired)
      assertEquals(waitFor(users.email(user.id)), Some(email))

  test("only the latest password reset can commit, even across concurrent confirmations"):
    fixture(): (users, verifier, user) =>
      val service = this.service(users, verifier)
      val old = RecoveryProof.Issued("previous")
      assert(waitFor(users.saveResetLink(user.id, email, "previous")))
      assert(waitFor(users.saveResetLink(user.id, email, digest)))
      assertEquals(waitFor(users.resetLinkUser(user.id, old)), None)
      assertEquals(waitFor(service.reset(user, password, TotpToken(""), old)), Expired)
      assert(waitFor(users.resetLinkUser(user.id, proof)).isDefined)
      val runs = List.fill(4)(service.reset(user, password, TotpToken(""), proof))
      assertEquals(waitFor(Future.sequence(runs)).count(_ == Confirmed(user)), 1)
      assertEquals(waitFor(users.resetLinkUser(user.id, proof)), None)
      assertEquals(waitFor(users.resetLinkUser(user.id, RecoveryProof.Legacy)), None)

  test("email changes require the latest proof and do not reactivate when the address changes back"):
    fixture(): (users, verifier, user) =>
      val service = this.service(users, verifier)
      val old = RecoveryProof.Issued("previous")
      assert(waitFor(users.saveChangeLink(user.id, "previous")))
      assert(waitFor(users.saveChangeLink(user.id, digest)))
      assertEquals(waitFor(users.changeLinkUser(user.id, old)), None)
      assertEquals(waitFor(service.changeEmail(user, next, None, old)), Expired)
      val runs = List.fill(4)(service.changeEmail(user, next, None, proof))
      assertEquals(waitFor(Future.sequence(runs)).count(_.isInstanceOf[Confirmed[?]]), 1)
      waitFor(users.setEmail(user.id, email))
      assertEquals(waitFor(service.changeEmail(user, next, None, proof)), Expired)
      assertEquals(waitFor(users.email(user.id)), Some(email))

  test("reopening supersedes old proofs and cannot be replayed after closing again"):
    fixture(): (users, verifier, user) =>
      val service = this.service(users, verifier)
      val old = RecoveryProof.Issued("previous")
      waitFor(users.disable(user, keepEmail = false, forever = false))
      val closed = waitFor(users.disabledById(user.id)).get
      assert(waitFor(users.saveReopenLink(closed.id, email, "previous")))
      assert(waitFor(users.saveReopenLink(closed.id, email, digest)))
      assertEquals(waitFor(users.reopenLinkUser(closed.id, old)), None)
      assertEquals(waitFor(service.reopen(closed, None, old)), Expired)
      val runs = List.fill(4)(service.reopen(closed, None, proof))
      assertEquals(waitFor(Future.sequence(runs)).count(_ == Confirmed(closed)), 1)
      waitFor(users.disable(user, keepEmail = false, forever = false))
      assertEquals(waitFor(service.reopen(closed, None, proof)), Expired)
      assertEquals(waitFor(service.reopen(closed, None, RecoveryProof.Legacy)), Expired)

  test("a disabled-account appeal consumes its reset link only on a confirmed submission"):
    fixture(): (users, verifier, user) =>
      val service = this.service(users, verifier)
      val (_, codes, _) = enroll(users, verifier, user)
      waitFor(users.disable(user, keepEmail = true, forever = false))
      val closed = waitFor(users.disabledById(user.id)).get
      assert(waitFor(users.saveResetLink(user.id, email, digest)))
      assertEquals(waitFor(service.appeal(closed, Some(wrong), proof)), Challenge(true))
      assert(waitFor(users.resetLinkUser(user.id, proof)).isDefined)
      assertEquals(waitFor(service.appeal(closed, Some(TotpToken(codes.head)), proof)), Confirmed(closed))
      assertEquals(waitFor(users.resetLinkUser(user.id, proof)), None)
      assert(waitFor(users.disabledById(user.id)).isDefined)

  test("a legacy reset cannot be reused or restored after a newer request"):
    fixture(): (users, verifier, user) =>
      val service = this.service(users, verifier)
      val legacy = RecoveryProof.Legacy
      assert(waitFor(users.resetLinkUser(user.id, legacy)).isDefined)
      assertEquals(waitFor(service.reset(user, password, TotpToken(""), legacy)), Confirmed(user))
      assertEquals(waitFor(service.reset(user, password, TotpToken(""), legacy)), Expired)
      assert(waitFor(users.saveResetLink(user.id, email, digest)))
      assertEquals(waitFor(service.reset(user, password, TotpToken(""), legacy)), Expired)
      assert(waitFor(users.resetLinkUser(user.id, proof)).isDefined)

  test("the rollout marker is shared across restarts and expires once"):
    fixture(): (users, _, _) =>
      val marker = users.coll.db.collection[lila.db.dsl.Coll]("security_protocol")
      val first = StringToken.Transition.start(marker)
      val start = waitFor(first.activeAt(nowInstant.plus(1.minute))).get
      val second = StringToken.Transition.start(marker)
      assertEquals(waitFor(second.activeAt(start.plus(19.minutes))), Some(start))
      assertEquals(waitFor(second.activeAt(start.plus(20.minutes))), None)
