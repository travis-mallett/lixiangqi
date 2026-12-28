package lila.security

import java.net.{ InetSocketAddress, URI, URLDecoder }
import java.nio.charset.StandardCharsets.UTF_8
import java.util.concurrent.atomic.AtomicInteger
import scala.concurrent.{ Await, ExecutionContext, Promise }

import com.sun.net.httpserver.HttpServer
import org.apache.pekko.actor.ActorSystem
import org.apache.pekko.stream.Materializer
import play.api.Configuration
import play.api.libs.json.Json
import play.api.libs.ws.ahc.StandaloneAhcWSClient

import lila.core.config.*

class ExternalLoginOidcTest extends munit.FunSuite:
  import ExternalLogin.*

  test("Google browser exchanges use only a verified ID token bound to the outstanding attempt"):
    given system: ActorSystem = ActorSystem("browser-google-test")
    given Executor = system.dispatcher
    given Scheduler = system.scheduler
    given Materializer = Materializer(system)
    given play.api.Mode = play.api.Mode.Test
    val ws = StandaloneAhcWSClient()
    val server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0)
    val issuer = new GoogleTestKey()
    val keys = new AtomicInteger
    val profiles = new AtomicInteger
    @volatile var response = Json.obj()
    @volatile var published = issuer.jwks
    @volatile var keyStatus = 200
    @volatile var keyAge = 0
    try
      server.createContext(
        "/",
        exchange =>
          val endpoint = exchange.getRequestURI.getPath
          val payload = endpoint match
            case "/keys" =>
              keys.incrementAndGet()
              exchange.getResponseHeaders.set("Cache-Control", "public, max-age=3600")
              exchange.getResponseHeaders.set("Age", keyAge.toString)
              published
            case "/token" => response
            case _ =>
              profiles.incrementAndGet()
              Json.obj("sub" -> "unused")
          val bytes = payload.toString.getBytes(UTF_8)
          exchange.getResponseHeaders.set("Content-Type", "application/json")
          exchange.sendResponseHeaders(if endpoint == "/keys" then keyStatus else 200, bytes.length)
          exchange.getResponseBody.write(bytes)
          exchange.close()
      )
      server.start()
      val base = s"http://127.0.0.1:${server.getAddress.getPort}"
      val net = NetConfig(
        NetDomain("local.test"),
        NetDomain("local.test"),
        BaseUrl("https://local.test"),
        AssetDomain("local.test"),
        AssetBaseUrl("https://local.test"),
        false,
        "Test",
        Nil,
        Nil,
        false,
        RateLimit.No,
        EmailAddress("test@example.org"),
        false
      )
      val cache = new lila.memo.CacheApi
      val client = "test-audience"
      val provider = Provider(
        "google",
        "Google",
        s"$base/auth",
        s"$base/token",
        None,
        client,
        Some("test"),
        "openid email"
      )
      val verifier = GoogleNativeLogin(ws, cache, () => Some(client), s"$base/keys")
      val service = ExternalLogin(
        Configuration("security.external.google.credentials_file" -> ""),
        net,
        ws,
        cache,
        verifier
      )
      def begin(returnTo: String = "/study") =
        val url = URI.create(service.begin(provider, "test-browser", Purpose.Login, returnTo))
        url.getRawQuery
          .split("&")
          .map: param =>
            val Array(name, value) = param.split("=", 2): @unchecked
            name -> URLDecoder.decode(value, UTF_8)
          .toMap
      def finish(params: Map[String, String]) =
        Await.result(service.complete(provider, "test-browser", params("state"), "fixture-code"), 10.seconds)
      val now = System.currentTimeMillis / 1000
      val claims = Json.obj(
        "iss" -> "https://accounts.google.com",
        "sub" -> "stable-subject",
        "aud" -> client,
        "iat" -> (now - 10),
        "exp" -> (now + 300),
        "email" -> "user@gmail.com",
        "email_verified" -> true
      )
      val first = begin()
      val second = begin()
      assertEquals(first("code_challenge_method"), "S256")
      assertNotEquals(first("nonce"), first("state"))
      assertNotEquals(first("nonce"), second("nonce"))
      assert(first("nonce").matches("[A-Za-z0-9_-]{43}"))
      response = Json.obj("id_token" -> issuer.token(claims ++ Json.obj("nonce" -> first("nonce"))))
      val pending = finish(first)
      assertEquals(
        pending.identity,
        Identity("google", "stable-subject", Some(EmailAddress("user@gmail.com")))
      )
      assertEquals(pending.returnTo, "/study")
      intercept[Failed](finish(first))
      intercept[Failed](finish(second))

      // The app's own OAuth state and PKCE challenge must survive provider login unchanged.
      List(
        "lixiangqi-mobile" -> "com.lixiangqi.mobile%3A%2Foauth",
        "xiangqi-kids" -> "org.lixiangqi.kids%3A%2Foauth"
      ).foreach: (app, redirect) =>
        val resume = s"/oauth?client_id=$app&redirect_uri=$redirect&provider=google&state=app-state" +
          s"&code_challenge=${challenge(random())}&code_challenge_method=S256"
        val attempt = begin(resume)
        response = Json.obj("id_token" -> issuer.token(claims ++ Json.obj("nonce" -> attempt("nonce"))))
        val resumed = finish(attempt)
        assertEquals(resumed.returnTo, resume)
        assertEquals(resumed.purpose, Purpose.Login)
        assertEquals(resumed.identity, pending.identity)

      val other = new GoogleTestKey()
      List("missing", "mismatch", "wrong key", "wrong audience", "expired", "issuer", "future", "no ID token")
        .foreach: scenario =>
          val params = begin()
          val bound = claims ++ Json.obj("nonce" -> params("nonce"))
          val raw = scenario match
            case "missing" => issuer.token(claims)
            case "mismatch" => issuer.token(claims ++ Json.obj("nonce" -> "other"))
            case "wrong key" => other.token(bound)
            case "wrong audience" => issuer.token(bound ++ Json.obj("aud" -> "other-client"))
            case "expired" => issuer.token(bound ++ Json.obj("exp" -> (now - 1)))
            case "issuer" => issuer.token(bound ++ Json.obj("iss" -> "https://other.test"))
            case "future" => issuer.token(bound ++ Json.obj("iat" -> (now + 180)))
            case _ => ""
          response = Json.obj("access_token" -> "unused") ++
            (if raw.isEmpty then Json.obj() else Json.obj("id_token" -> raw))
          val failed = intercept[Failed](finish(params))
          assertEquals(failed.stage, Stage.Token, scenario)
          assert(!failed.getMessage.contains(params("nonce")))
          assertEquals(failed.getCause, null)
      assertEquals(Await.result(verifier.verify(issuer.token(claims)), 10.seconds), pending.identity)
      assertEquals(keys.get(), 1)
      // A provider can start signing with a new key before the cached set expires.
      val rotated = new GoogleTestKey("next")
      published = rotated.jwks
      val browser = begin()
      response = Json.obj("id_token" -> rotated.token(claims ++ Json.obj("nonce" -> browser("nonce"))))
      val nativeToken = rotated.token(claims)
      val completing = service.complete(provider, "test-browser", browser("state"), "fixture-code")
      val native = List.fill(8)(verifier.verify(nativeToken))
      assertEquals(Await.result(completing, 10.seconds).identity, pending.identity)
      native.foreach(check => assertEquals(Await.result(check, 10.seconds), pending.identity))
      assertEquals(keys.get(), 2)
      assertEquals(Await.result(verifier.verify(nativeToken), 10.seconds), pending.identity)
      val priorToken = issuer.token(claims)
      intercept[GoogleNativeLogin.InvalidCredential](Await.result(verifier.verify(priorToken), 10.seconds))
      assertEquals(keys.get(), 2)

      // An expired response cannot be reused. A failed early refresh must preserve the valid set.
      // Install the second lookup before allowing the first loader to complete. Run callbacks
      // inline so it starts before the async cache can finish recording the first response's TTL.
      val release = Promise[Unit]()
      val inlineCallbacks = ExecutionContext.fromExecutor: task =>
        release.future.foreach(_ => task.run())(using ExecutionContext.parasitic)
      val fresh = GoogleNativeLogin(ws, new lila.memo.CacheApi, () => Some(client), s"$base/keys")(using
        inlineCallbacks
      )
      keyAge = 3600
      val expired = fresh.verify(nativeToken)
      val reloaded = expired.flatMap { _ =>
        assertEquals(keys.get(), 3)
        keyAge = 0
        fresh.verify(nativeToken)
      }(using inlineCallbacks)
      release.success(())
      assertEquals(Await.result(expired, 10.seconds), pending.identity)
      assertEquals(Await.result(reloaded, 10.seconds), pending.identity)
      assertEquals(keys.get(), 4)
      keyStatus = 503
      (1 to 3).foreach: _ =>
        intercept[GoogleNativeLogin.InvalidCredential](Await.result(fresh.verify(priorToken), 10.seconds))
      assertEquals(Await.result(fresh.verify(nativeToken), 10.seconds), pending.identity)
      assertEquals(keys.get(), 5)
      assertEquals(profiles.get(), 0)
    finally
      server.stop(0)
      ws.close()
      Await.result(system.terminate(), 10.seconds)
