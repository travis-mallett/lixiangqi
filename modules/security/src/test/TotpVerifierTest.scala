package lila.security

import org.apache.pekko.actor.ActorSystem
import reactivemongo.api.AsyncDriver
import scala.concurrent.{ Await, Future }

import lila.core.config.CollName
import lila.core.security.HashedPassword
import lila.db.dsl.{ *, given }
import lila.user.{ TotpToken, UserRepo }
import lila.user.TotpSecret.{ decode, totp }

class TotpVerifierTest extends munit.FunSuite:
  private given Executor = scala.concurrent.ExecutionContext.global
  private def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)
  private def now = System.currentTimeMillis / 30000
  private val browser = "browser"

  private def fixture(expectNotification: Boolean = false)(
      run: (UserRepo, TotpVerifier, User) => Unit
  ): Unit =
    val uri = sys.env.get("LIXIANGQI_EXTERNAL_LOGIN_TEST_URI")
    assume(uri.isDefined)
    val driver = new AsyncDriver()
    val db = lila.db.Db(
      "two-factor",
      uri.get.stripSuffix("/") + "/totp_" +
        java.util.UUID.randomUUID().toString.replace("-", ""),
      driver
    )
    val users = UserRepo(db(CollName("user4")))
    val system = ActorSystem("totp-test")
    given Scheduler = system.scheduler
    given play.api.Mode = play.api.Mode.Test
    val notified = new java.util.concurrent.ConcurrentLinkedQueue[UserId]()
    val verifier = new TotpVerifier(
      users,
      new lila.memo.CacheApi,
      u =>
        notified.add(u.id)
        ()
    )
    try
      val user = waitFor(
        users.create(
          UserName("alice"),
          Some(HashedPassword(Array.fill(39)(1.toByte))),
          EmailAddress("alice@example.org"),
          false,
          false
        )
      ).get
      run(users, verifier, user)
      assertEquals(notified.size, if expectNotification then 1 else 0)
      if expectNotification then assertEquals(notified.peek(), user.id)
    finally
      waitFor(users.coll.db.drop())
      waitFor(driver.close())
      waitFor(system.terminate())

  private def enroll(users: UserRepo, verifier: TotpVerifier, user: User) =
    val secret = verifier.issue(user.id, browser)
    val data = SecurityForm.TwoFactor(secret, "", decode(secret).totp(now))
    val codes = waitFor(verifier.setup(user.id, browser, data)).get
    val active = waitFor(users.byId(user.id)).get
    (active, codes, data)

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
