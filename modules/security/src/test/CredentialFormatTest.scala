package lila.security

import play.api.{ Configuration, Mode }
import scalalib.Iso
import scalalib.net.Bearer

import lila.common.CryptoHash
import lila.core.config.{ BaseUrl, Secret }
import lila.core.net.Origin
import lila.oauth.{ AccessToken, LegacyClientApi, OAuthScope, OAuthSignedClients, Protocol, TokenScopes }

class CredentialFormatTest extends munit.FunSuite:
  private given Executor = scala.concurrent.ExecutionContextOpportunistic
  private given Iso[String, String] = Iso(identity, identity)
  private val secret = Secret("test-key-棋")

  test("the email proof and timestamped account links retain their encoded payloads and signatures"):
    // Fix the timestamp, nonce and lookup result to compare signatures independently of expiry.
    val magic = "YWxpY2V8MTcyNTAwMDAwMDAwMC9hYmNkZWZnaGlqa2xtbm9wQUJDREVGR0hJSktMTU5PUHw1OWUzZmE1ZDk2MDE0NA=="
    assertEquals(CryptoHash.sha256(magic), "d44abc91a4849ef52cc62417d036cb75d49c65098d87a0d9580790d1d23dbb6e")
    val fixtures = List(
      ("alice@example.org", Some(10), "YWxpY2V8YjdhNDU4ZjBjYnwxMTM5OTdmZjgzZjI2Zg=="),
      ("1725000000000/abcdefghijklmnopABCDEFGHIJKLMNOP", None, magic),
      ("1725000000000", None, "YWxpY2V8MTcyNTAwMDAwMDAwMHwyYTZlM2RlMTZhNDg0ZQ=="),
      ("1725000000000/abc", None, "YWxpY2V8MTcyNTAwMDAwMDAwMC9hYmN8OTJlZDZmNTljNTQ1ZjY=")
    )
    scala.concurrent.Future
      .traverse(fixtures): (current, size, expected) =>
        val token = StringToken[String](secret, _ => fuccess(current), currentValueHashSize = size)
        for
          encoded <- token.make("alice")
          payload <- token.read(expected)
        yield
          assertEquals(encoded, expected)
          assertEquals(payload, Some("alice"))
      .map(_ => ())

  test("the second factor browser binding preserves the derived key, payload and cookie"):
    val derived = Secret(CryptoHash.Hmac(secret.value).sha256("lixiangqi/turnstile-cookie/v1"))
    assertEquals(derived.value, "6d738a31beeaea8f697eabf702bcec2f6cd7c07e99fabd8fc9eb943538ac90fa")
    val payload = TurnstileCookie.binding(derived, "alice", "test-象棋")
    assertEquals(payload, "4b29a9bba8a6de0a427696e9ce7105a1bb40495dd09bb564251ea554317caa8f")
    val token = StringToken[String](derived, _ => fuccess("1725000000000"), currentValueHashSize = None)
    token
      .make(payload)
      .map: result =>
        assertEquals(
          result,
          "NGIyOWE5YmJhOGE2ZGUwYTQyNzY5NmU5Y2U3MTA1YTFiYjQwNDk1ZGQwOWJiNTY0" +
            "MjUxZWE1NTQzMTdjYWE4ZnwxNzI1MDAwMDAwMDAwfGJkNmE2YjBiZTQxYjA5"
        )

  test("HTTP and socket authentication use the same token id and signed bearer"):
    given Mode = Mode.Prod
    val config = Configuration(
      "oauth.signedClients.mobile.secrets" -> List(secret.value),
      "oauth.signedClients.takex3.secrets" -> List("fixture")
    )
    val clients = OAuthSignedClients(config, BaseUrl("https://local.test"))
    val bearer = Bearer("test-token")
    val signature = "1492554c439eadb2400772e38edacc833fff1c51"
    val id = AccessToken.idFrom(bearer)
    assertEquals(id.value, "4c5dc9b7708905f77f5e5d16316b5dfb425e68cb326dcd55a860e90a7707031e")
    assertEquals(AccessToken.idFromPresented(Bearer(s"test-token:$signature")), id)
    val token = AccessToken.ForAuth(
      UserId("alice"),
      TokenScopes(List(OAuthScope.Web.Mobile)),
      id,
      Some(Origin("org.lichess.mobile://")),
      None
    )
    assert(clients.allow(bearer, token, Some(signature)))
    assert(!clients.allow(bearer, token, Some("other")))

  test("client secrets and authorization codes use hex while PKCE uses unpadded base64url"):
    val hash = "4c5dc9b7708905f77f5e5d16316b5dfb425e68cb326dcd55a860e90a7707031e"
    assertEquals(Protocol.AuthorizationCode("test-token").hashed, hash)
    val stored = LegacyClientApi.HashedClientSecret(hash)
    assert(LegacyClientApi.ClientSecret("test-token").matches(stored))
    assert(!LegacyClientApi.ClientSecret("other").matches(stored))
    val verifier = Protocol.CodeVerifier("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ")
    assert(verifier.matches(Protocol.CodeChallenge("RqIZl4LIgn8KxW9QO-nTnv7pf0CnNrksx9fF-CXP2FE")))
    assert(!verifier.matches(Protocol.CodeChallenge("other")))
