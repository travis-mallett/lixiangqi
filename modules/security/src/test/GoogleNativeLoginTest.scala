package lila.security

import java.nio.charset.StandardCharsets.UTF_8
import java.security.{ KeyPairGenerator, Signature }
import java.util.Base64
import play.api.libs.json.*

class GoogleNativeLoginTest extends munit.FunSuite:
  private val signingKey = new GoogleTestKey()
  private val now = 1_800_000_000_000L
  private val audience = "mobile-test.apps.googleusercontent.com"
  private val claims = Json.obj(
    "iss" -> "https://accounts.google.com",
    "aud" -> audience,
    "sub" -> "google-subject",
    "iat" -> (now / 1000 - 10),
    "exp" -> (now / 1000 + 3600),
    "email" -> "tester@gmail.com",
    "email_verified" -> true
  )
  private def token(payload: JsObject = claims, algorithm: String = "RS256"): String =
    signingKey.token(payload, algorithm)

  private def verify(raw: String) = GoogleNativeLogin.verifyWithKey(raw, audience, signingKey.publicKey, now)

  test("native and browser Google identities use the same stable subject and trusted email"):
    assertEquals(Some(verify(token())), ExternalLogin.readIdentity("google", claims))
    assertEquals(verify(token()).verifiedEmail.map(_.value), Some("tester@gmail.com"))

  test("both documented Google issuers are accepted"):
    assertEquals(verify(token(claims ++ Json.obj("iss" -> "accounts.google.com"))).subject, "google-subject")

  test("wrong audience, issuer, expiry, future issue time and missing claims fail closed"):
    val invalid = List(
      claims ++ Json.obj("aud" -> "another-client"),
      claims ++ Json.obj("iss" -> "https://attacker.example"),
      claims ++ Json.obj("exp" -> (now / 1000)),
      claims ++ Json.obj("iat" -> (now / 1000 + 300)),
      claims - "exp",
      claims - "iat",
      claims - "sub"
    )
    invalid.foreach: payload =>
      intercept[GoogleNativeLogin.InvalidCredential](verify(token(payload)))

  test("invalid signature and algorithm are rejected"):
    val otherKey = KeyPairGenerator.getInstance("RSA").generateKeyPair().getPublic
    intercept[GoogleNativeLogin.InvalidCredential]:
      GoogleNativeLogin.verifyWithKey(token(), audience, otherKey, now)
    intercept[GoogleNativeLogin.InvalidCredential](verify(token(algorithm = "none")))

  test("third-party email cannot bypass LiXiangQi email verification"):
    assertEquals(verify(token(claims ++ Json.obj("email" -> "user@example.com"))).verifiedEmail, None)
    assertEquals(verify(token(claims ++ Json.obj("email_verified" -> false))).verifiedEmail, None)

  test("malformed tokens fail without echoing credentials"):
    val raw = "private-credential"
    val failure = intercept[GoogleNativeLogin.InvalidCredential](verify(raw))
    assert(!failure.toString.contains(raw))
    assertEquals(failure.getCause, null)

  test("the browser requires its signed nonce while native credentials remain nonce-optional"):
    def browser(raw: String) =
      GoogleNativeLogin.verifyWithKey(raw, audience, signingKey.publicKey, now, Some("expected"))
    assertEquals(browser(token(claims ++ Json.obj("nonce" -> "expected"))), verify(token()))
    List(claims, claims ++ Json.obj("nonce" -> "other"), claims ++ Json.obj("nonce" -> 1)).foreach: bad =>
      intercept[GoogleNativeLogin.InvalidCredential](browser(token(bad)))

  test("Google key lifetime follows provider cache directives and response age"):
    def ttl(value: String, age: String = "0") = GoogleNativeLogin.lifetime(Some(value), Some(age))
    assertEquals(ttl("public, max-age=1800, must-revalidate", "1720"), 80.seconds)
    assertEquals(ttl("public, max-age=1800", "1801"), 0.seconds)
    assertEquals(ttl("public, max-age=7200", "5300"), 1900.seconds)
    assertEquals(ttl("no-store, max-age=240"), 0.seconds)
    assertEquals(ttl("no-cache"), 0.seconds)
    assertEquals(ttl("public, max-age=0"), 0.seconds)
    assertEquals(ttl("public, max-age=7200"), 1.hour)
    assertEquals(GoogleNativeLogin.lifetime(None, None), 1.hour)

private[security] final class GoogleTestKey(kid: String = "test"):
  private val pair = KeyPairGenerator.getInstance("RSA").generateKeyPair()
  val publicKey = pair.getPublic.asInstanceOf[java.security.interfaces.RSAPublicKey]
  def jwks = Json.obj(
    "keys" -> Json.arr(
      Json.obj(
        "kid" -> kid,
        "kty" -> "RSA",
        "alg" -> "RS256",
        "n" -> encoded(publicKey.getModulus.toByteArray.dropWhile(_ == 0)),
        "e" -> encoded(publicKey.getPublicExponent.toByteArray.dropWhile(_ == 0))
      )
    )
  )
  private def encoded(bytes: Array[Byte]) = Base64.getUrlEncoder.withoutPadding.encodeToString(bytes)
  def token(payload: JsObject, algorithm: String = "RS256"): String =
    val content = encoded(Json.obj("alg" -> algorithm, "kid" -> kid).toString.getBytes(UTF_8)) + "." +
      encoded(payload.toString.getBytes(UTF_8))
    val signer = Signature.getInstance("SHA256withRSA")
    signer.initSign(pair.getPrivate)
    signer.update(content.getBytes(UTF_8))
    content + "." + encoded(signer.sign())
