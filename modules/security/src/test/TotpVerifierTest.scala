package lila.security

import scala.concurrent.Future
import lila.db.dsl.{ *, given }
import lila.user.TotpToken
import lila.user.TotpSecret.{ decode, totp }

class TotpVerifierTest extends TwoFactorFixture:
  test("enrollment accepts only the most recent server secret for the same user and session"):
    fixture(): (users, verifier, user) =>
      val original = verifier.issue(user.id, browser)
      val secret = verifier.issue(user.id, browser)
      assertEquals(decode(secret).secret.length, 20)
      def data(s: String) = SecurityForm.TwoFactor(s, "", decode(s).totp(now))
      assertEquals(waitFor(verifier.setup(user.id, browser, data(original))), None)
      assertEquals(waitFor(verifier.setup(UserId("bob"), browser, data(secret))), None)
      assertEquals(waitFor(verifier.setup(user.id, "other", data(secret))), None)
      val correct = data(secret)
      assertEquals(waitFor(verifier.setup(user.id, browser, correct.copy(token = TotpToken("")))), None)
      assert(waitFor(verifier.setup(user.id, browser, correct)).isDefined)
      assertEquals(verifier.pending(user.id, browser), None)
      assertEquals(waitFor(verifier.setup(user.id, browser, correct)), None)
      assert(!waitFor(verifier.verify(waitFor(users.byId(user.id)).get, correct.token)))

  test("an existing enrollment accepts a time step just once under concurrency and excludes older steps"):
    fixture(): (users, verifier, user) =>
      val secret = decode("base32secret3232")
      waitFor(users.coll.update.one($id(user.id), $set("totp" -> secret.secret)))
      val active = waitFor(users.byId(user.id)).get
      val step = now
      val token = secret.totp(step)
      val results = waitFor(Future.sequence(List.fill(4)(verifier.verify(active, token))))
      assertEquals(results.count(identity), 1)
      assert(!waitFor(verifier.verify(active, secret.totp(step - 1))))
      assertEquals(waitFor(users.coll.primitiveOne[Long]($id(user.id), "totpLastPeriod")), Some(step))

  test("one rolling allowance across methods permits four typos then success and blocks after five failures"):
    fixture(): (users, verifier, user) =>
      val (active, codes, _) = enroll(users, verifier, user)
      (1 to 4).foreach(_ => assert(!waitFor(verifier.verify(active, TotpToken("invalid")))))
      assert(waitFor(verifier.verify(active, TotpToken(codes.head))))
      assert(!waitFor(verifier.verify(active, TotpToken(codes.head))))
      assert(!waitFor(verifier.disable(active, TotpToken(codes(1)))))
      waitFor(users.coll.update.one($id(user.id), $set("totpAttempts.4.at" -> nowInstant.minusSeconds(901))))
      assert(waitFor(verifier.verify(active, TotpToken(codes(1)))))

  test("recovery codes are digested, consumed once, replaced together and cleared on disable"):
    fixture(expectNotification = true): (users, verifier, user) =>
      val (active, codes, _) = enroll(users, verifier, user)
      assertEquals(codes.distinct.size, 10)
      assert(codes.forall(_.matches("[A-Z2-7]{4}(-[A-Z2-7]{4}){3}")))
      def stored = waitFor(users.coll.primitiveOne[List[String]]($id(user.id), "totpRecoveryCodes"))
      assert(stored.exists(digests => digests.size == 10 && digests.forall(_.matches("[0-9a-f]{64}"))))
      val results = waitFor(Future.sequence(List.fill(3)(verifier.verify(active, TotpToken(codes.head)))))
      assertEquals(results.count(identity), 1)
      assertEquals(stored.map(_.size), Some(9))
      val replacement = waitFor(verifier.regenerate(active, TotpToken(codes(1)))).get
      assertEquals(replacement.distinct.size, 10)
      assert(!waitFor(verifier.verify(active, TotpToken(codes(2)))))
      assert(waitFor(verifier.disable(active, TotpToken(replacement.head))))
      assertEquals(stored, None)
      assertEquals(waitFor(users.coll.primitiveOne[Long]($id(user.id), "totpLastPeriod")), None)
      assertEquals(waitFor(users.byId(user.id)).get.totpSecret, None)
      assert(!waitFor(verifier.verify(active, TotpToken(replacement(1)))))
