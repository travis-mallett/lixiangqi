package lila.security

import java.math.BigInteger
import java.security.{ KeyFactory, PublicKey }
import java.security.spec.RSAPublicKeySpec
import java.util.Base64

import com.google.api.client.json.gson.GsonFactory
import com.google.api.client.json.webtoken.JsonWebSignature
import com.google.auth.oauth2.TokenVerifier
import org.playframework.cachecontrol.{ CacheDirectiveParser, CacheDirectives }
import play.api.libs.json.*
import play.api.libs.ws.StandaloneWSClient

import lila.common.CryptoHash

/** Native Google credentials use the same subject and email policy as browser login. Fetch public keys
  * asynchronously; Google's verifier performs the cryptographic checks locally.
  */
final class GoogleNativeLogin private[security] (
    ws: StandaloneWSClient,
    cache: lila.memo.CacheApi,
    clientId: () => Option[String],
    certificatesUrl: String = "https://www.googleapis.com/oauth2/v3/certs"
)(using
    Executor
):
  import GoogleNativeLogin.*

  private val keys = cache[String, KeySet](1, "google.native.keys"):
    _.expireAfter[String, KeySet]((_, set) => set.ttl, (_, set, _) => set.ttl, (_, _, remaining) => remaining)
      .buildAsyncFuture: _ =>
        ws.url(certificatesUrl)
          .withRequestTimeout(10.seconds)
          .withFollowRedirects(false)
          .get()
          .map: response =>
            if response.status != 200 then throw InvalidCredential()
            val published = (Json.parse(response.body) \ "keys")
              .as[List[JsValue]]
              .filter(k => (k \ "kty").asOpt[String].contains("RSA"))
              .map: k =>
                def integer(name: String) = BigInteger(1, Base64.getUrlDecoder.decode((k \ name).as[String]))
                (k \ "kid").as[String] -> KeyFactory
                  .getInstance("RSA")
                  .generatePublic(RSAPublicKeySpec(integer("n"), integer("e")))
              .toMap
            if published.isEmpty then throw InvalidCredential()
            KeySet(published, lifetime(response.header("Cache-Control"), response.header("Age")))

  // A newly published signing key may appear before expiry. Share one refresh across browser
  // and native sign-ins, and bound retries even when the provider is unavailable.
  // Use the returned set directly. A second lookup can still see the previous set during refresh.
  private val rotations = cache.unit[Option[KeySet]]("google.native.refresh"):
    def interval(set: Option[KeySet]) = set.fold(30.seconds)(_.ttl.min(30.seconds))
    _.expireAfter[Unit, Option[KeySet]](
      (_, set) => interval(set),
      (_, set, _) => interval(set),
      (_, _, remaining) => remaining
    )
      .buildAsyncFuture: _ =>
        keys
          .synchronous()
          .refresh("google")
          .map(Option.apply)
          .recover:
            case scala.util.control.NonFatal(_) => None

  private def publicKey(kid: String): Fu[PublicKey] =
    keys.getIfPresent("google") match
      case None => keys.get("google").map(_.requireKey(kid))
      case Some(cached) =>
        cached.flatMap: set =>
          set.values.get(kid) match
            case Some(key) => fuccess(key)
            case None =>
              rotations.get(()).map(_.getOrElse(throw InvalidCredential()).requireKey(kid))

  def verify(raw: String): Fu[ExternalLogin.Identity] = verifyIdToken(raw, None)

  private[security] def verifyBrowser(raw: String, nonce: String): Fu[ExternalLogin.Identity] =
    verifyIdToken(raw, Some(nonce))

  private def verifyIdToken(raw: String, expectedNonce: Option[String]): Fu[ExternalLogin.Identity] =
    scala.util
      .Try:
        val audience = clientId().getOrElse(throw InvalidCredential())
        val parsed = parse(raw)
        validateClaims(parsed, audience, System.currentTimeMillis())
        audience -> Option(parsed.getHeader.getKeyId).filter(_.nonEmpty).getOrElse(throw InvalidCredential())
      .fold(
        _ => fufail(InvalidCredential()),
        (audience, kid) =>
          publicKey(kid).map(key => verifyWithKey(raw, audience, key, expectedNonce = expectedNonce))
      )

object GoogleNativeLogin:
  case class InvalidCredential() extends Exception("Invalid Google credential")
  private val json = GsonFactory.getDefaultInstance

  private case class KeySet(values: Map[String, PublicKey], ttl: FiniteDuration):
    def requireKey(kid: String): PublicKey = values.getOrElse(kid, throw InvalidCredential())

  private[security] def lifetime(control: Option[String], age: Option[String]): FiniteDuration =
    import CacheDirectives.*
    val directives =
      control.flatMap(value => scala.util.Try(CacheDirectiveParser.parse(value)).toOption).getOrElse(Nil)
    val revalidate = directives.exists:
      case NoStore | NoCache(_) => true
      case _ => false
    if revalidate then 0.seconds
    else
      val maxAge = directives.collectFirst { case MaxAge(delta) => delta.seconds }.getOrElse(1.hour.toSeconds)
      val elapsed = age.flatMap(_.trim.toLongOption).filter(_ >= 0).getOrElse(0L)
      (maxAge - elapsed).max(0L).min(1.hour.toSeconds).seconds

  private def parse(raw: String): JsonWebSignature =
    if raw.isEmpty || raw.length > 8192 then throw InvalidCredential()
    JsonWebSignature.parse(json, raw)

  private def validateClaims(token: JsonWebSignature, audience: String, now: Long): Unit =
    val p = token.getPayload
    if token.getHeader.getAlgorithm != "RS256" || p.getAudience != audience ||
      !Set("https://accounts.google.com", "accounts.google.com").contains(p.getIssuer) ||
      p.getExpirationTimeSeconds == null || p.getExpirationTimeSeconds <= now / 1000 ||
      p.getIssuedAtTimeSeconds == null || p.getIssuedAtTimeSeconds > now / 1000 + 60
    then throw InvalidCredential()

  private[security] def verifyWithKey(
      raw: String,
      audience: String,
      key: PublicKey,
      now: Long = System.currentTimeMillis(),
      expectedNonce: Option[String] = None
  ): ExternalLogin.Identity =
    try
      val parsed = parse(raw)
      validateClaims(parsed, audience, now)
      val verified = TokenVerifier
        .newBuilder()
        .setAudience(audience)
        .setIssuer(parsed.getPayload.getIssuer)
        .setPublicKey(key)
        .setClock(() => now)
        .build()
        .verify(raw)
      val claims = Json.parse(json.toString(verified.getPayload))
      expectedNonce.foreach: expected =>
        val actual = (claims \ "nonce").asOpt[String].getOrElse(throw InvalidCredential())
        if expected.isEmpty || !CryptoHash.equal(expected, actual) then throw InvalidCredential()
      ExternalLogin
        .readIdentity("google", claims)
        .getOrElse(throw InvalidCredential())
    catch case scala.util.control.NonFatal(_) => throw InvalidCredential()
