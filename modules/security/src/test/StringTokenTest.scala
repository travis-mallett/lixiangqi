package lila.security

import scala.concurrent.Await
import scalalib.Iso

import lila.common.CryptoHash
import lila.common.String.base64
import lila.core.config.Secret

class StringTokenTest extends munit.FunSuite:
  import StringToken.*
  private given Executor = scala.concurrent.ExecutionContextOpportunistic
  private given Iso[String, String] = Iso(identity, identity)
  private def await[A](f: Fu[A]): A = Await.result(f, 5.seconds)
  private val secret = Secret("local-link-fixture")
  private val issued = millisToInstant(1800000000000L)
  private val snapshot = "private@example.org"
  private def tokens(purpose: Purpose, now: Instant = issued, value: String = snapshot) =
    StringToken[String](secret, purpose, Transition.closed, _ => fuccess(value), () => now)

  test("the authenticated format binds the purpose, issue time, nonce, state and payload"):
    Purpose.values.foreach: purpose =>
      val links = tokens(purpose)
      val token = await(links.make("alice"))
      val raw = base64.decode(token).get
      val parts = raw.split('|')
      assertEquals(parts.length, 6)
      assertEquals(parts.head, "v1")
      assertEquals(parts(1), issued.toMillis.toString)
      assertEquals(parts(2).length, 32)
      assert(parts(3).matches("[0-9a-f]{32}"))
      assertEquals(parts(4), "alice")
      assert(parts(5).matches("[0-9a-f]{32}"))
      val key = CryptoHash.Hmac(secret.value).sha256(s"lixiangqi/token/${purpose.domain}/v1")
      val mac = CryptoHash.Hmac(key)
      assertEquals(parts(3), mac.sha256(s"state|$snapshot").take(32))
      assertEquals(parts.last, mac.sha256(parts.init.mkString("|")).take(32))
      assert(!raw.contains(snapshot))
      assertNotEquals(await(links.make("alice")), token)
      assertEquals(await(links.read(token)), Some("alice"))
      assertEquals(await(tokens(purpose, value = "changed").read(token)), None)
      Purpose.values
        .filterNot(_ == purpose)
        .foreach: other =>
          assertEquals(await(tokens(other).read(token)), None)

  test("each deadline is exclusive, including the 24 hour signup deadline"):
    assertEquals(Purpose.EmailConfirm.lifetime, 24.hours)
    Purpose.values.foreach: purpose =>
      val token = await(tokens(purpose).make("alice"))
      val deadline = issued.plus(purpose.lifetime)
      assertEquals(await(tokens(purpose, issued.minus(1.millis)).read(token)), None)
      assertEquals(await(tokens(purpose, deadline.minus(1.millis)).read(token)), Some("alice"))
      assertEquals(await(tokens(purpose, deadline).read(token)), None)

  test("malformed or expired input is rejected before account state is queried"):
    val links = StringToken[String](
      secret,
      Purpose.EmailChange,
      Transition.closed,
      _ => fail("unexpected state read"),
      () => issued.plus(30.minutes)
    )
    val token = await(tokens(Purpose.EmailChange).make("alice"))
    List(token, "!", base64.encode("v1|bad"), "a" * 2049, base64.encode("broken|" + "0" * 32)).foreach: raw =>
      assertEquals(await(links.read(raw)), None)

  test("legacy reset and reopen proofs retain distinct schemas and original expiry"):
    val reset = "YWxpY2V8MTcyNTAwMDAwMDAwMC9hYmN8OTJlZDZmNTljNTQ1ZjY="
    val reopen = "YWxpY2V8MTcyNTAwMDAwMDAwMHwyYTZlM2RlMTZhNDg0ZQ=="
    val stamp = millisToInstant(1725000000000L)
    val rollout = new Transition(fuccess(Some(stamp.plus(5.minutes))))
    def check(purpose: Purpose, token: String, offset: FiniteDuration) =
      val links = StringToken[String](
        Secret("test-key-棋"),
        purpose,
        rollout,
        _ => fuccess("abc"),
        () => stamp.plus(offset)
      )
      await(links.read(token))
    assertEquals(check(Purpose.PasswordReset, reset, 9.minutes), Some("alice"))
    assertEquals(check(Purpose.Reopen, reopen, 19.minutes), Some("alice"))
    assertEquals(check(Purpose.Reopen, reset, 9.minutes), None)
    assertEquals(check(Purpose.PasswordReset, reopen, 9.minutes), None)
    assertEquals(check(Purpose.PasswordReset, reset, 10.minutes), None)
    assertEquals(check(Purpose.Reopen, reopen, 20.minutes), None)
