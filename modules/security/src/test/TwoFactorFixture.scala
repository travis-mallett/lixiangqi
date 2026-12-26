package lila.security

import org.apache.pekko.actor.ActorSystem
import reactivemongo.api.AsyncDriver
import scala.concurrent.Await

import lila.core.config.CollName
import lila.core.security.HashedPassword
import lila.user.UserRepo
import lila.user.TotpSecret.{ decode, totp }

abstract class TwoFactorFixture extends munit.FunSuite:
  protected given Executor = scala.concurrent.ExecutionContext.global
  protected def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)
  protected def now = System.currentTimeMillis / 30000
  protected val browser = "browser"

  protected def fixture(expectNotification: Boolean = false)(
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

  protected def enroll(users: UserRepo, verifier: TotpVerifier, user: User) =
    val secret = verifier.issue(user.id, browser)
    val data = SecurityForm.TwoFactor(secret, "", decode(secret).totp(now))
    val codes = waitFor(verifier.setup(user.id, browser, data)).get
    val active = waitFor(users.byId(user.id)).get
    (active, codes, data)
