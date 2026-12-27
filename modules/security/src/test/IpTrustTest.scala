package lila.security

import play.api.libs.typedmap.TypedMap
import play.api.mvc.{ Headers, RequestHeader }
import play.api.mvc.request.{ RemoteConnection, RequestFactory, RequestTarget }
import scala.concurrent.Await
import lila.core.config.{ RateLimit, Secret }
import lila.core.email.UserStrOrEmail
import lila.core.net.IpAddress
import lila.core.security.{ Ip2ProxyApi, IsProxy }

class IpTrustTest extends munit.FunSuite:
  private given Executor = scala.concurrent.ExecutionContext.parasitic

  private def request(path: String, address: String = "192.0.2.1") = RequestFactory.plain.createRequestHeader(
    RemoteConnection(address, true, None),
    "POST",
    RequestTarget(path, path, Map.empty),
    "HTTP/1.1",
    Headers(),
    TypedMap.empty
  )

  private def trust(proxy: IsProxy, trusted: IpAddress => Boolean = _ => false) =
    val classifier = new Ip2ProxyApi:
      def ofReq(req: RequestHeader) = fuccess(proxy)
      def ofIp(ip: IpAddress) = fail("unexpected second lookup")
      def keepProxies(ips: Seq[IpAddress]) = fail("unexpected batch lookup")
    given RateLimit = RateLimit.No
    IpTrust(classifier, null, null, trusted)

  private def waitFor(result: Fu[Int]) = Await.result(result, 5.seconds)

  test("discounting a charged lookup cannot make it free"):
    val discount = IpTrust.antiScraping(5, 1)(IsProxy.search)
    assertEquals(IpTrust.scaledCost(1, discount), 1)
    assertEquals(IpTrust.scaledCost(5, discount), 2)
    assertEquals(IpTrust.scaledCost(2, 3), 6)
    assertEquals(IpTrust.scaledCost(0, 3), 0)
    assertEquals(IpTrust.scaledCost(2, 0), 0)

  test("positive fractional costs still charge one password credit"):
    val req = request("/api/mobile/auth/login")
    assertEquals(waitFor(trust(IsProxy.search).passwordCost(req)), 1)
    assertEquals(waitFor(trust(IsProxy.empty).passwordCost(req)), 1)
    assertEquals(waitFor(trust(IsProxy.vpn).passwordCost(req)), 6)

  test("native sign-in and registration share one weighted request allowance per address"):
    List(
      IsProxy.empty -> 30,
      IsProxy.search -> 30,
      IsProxy.server -> 15,
      IsProxy.vpn -> 10,
      IsProxy.residential -> 10
    ).foreach: (proxy, budget) =>
      val ipTrust = trust(proxy)
      var calls = 0
      def hit(endpoint: String, address: String = "192.0.2.1") =
        given RequestHeader = request(s"/api/mobile/auth/$endpoint", address)
        waitFor:
          ipTrust.mobileAuth(endpoint != "login", fuccess(403), fuccess(429)):
            assertEquals(summon[IsProxy], proxy)
            calls += 1
            fuccess(200)
      val paths = List("registration-code", "register", "login")
      (0 until budget).foreach(i => assertEquals(hit(paths(i % paths.size)), 200))
      paths.foreach(endpoint => assertEquals(hit(endpoint), 429))
      assertEquals(calls, budget)
      assertEquals(hit("login", "192.0.2.2"), 200)

  test("restricted networks cannot start any native registration flow but can attempt sign-in"):
    List(IsProxy.tor, IsProxy.public).foreach: proxy =>
      val ipTrust = trust(proxy)
      List("registration-code", "register", "google/register").foreach: endpoint =>
        given RequestHeader = request(s"/api/mobile/auth/$endpoint")
        val rejected = ipTrust.mobileAuth[Int](true, fuccess(403), fuccess(429)):
          fail("registration must stop before provider or email work")
        assertEquals(waitFor(rejected), 403)
      given RequestHeader = request("/api/mobile/auth/login")
      assertEquals(waitFor(ipTrust.mobileAuth(false, fuccess(403), fuccess(429))(fuccess(200))), 200)

  test("the password budget follows a normalized account across browser and native requests"):
    given RateLimit = RateLimit.Yes
    val secret = Secret(java.util.Base64.getEncoder.encodeToString(Array.fill(32)(1.toByte)))
    val hasher = PasswordHasher(secret, 2)
    def attempt(name: String, path: String) = waitFor:
      hasher.rateLimit(fuccess(429), RateLimit.Yes, 1)(UserStrOrEmail(name).normalize, request(path)):
        charge =>
          charge()
          fuccess(401)
    (1 to 10).foreach(_ => assertEquals(attempt("Alice", "/login"), 401))
    assertEquals(attempt("alice", "/api/mobile/auth/login"), 429)
    assertEquals(attempt("Bob", "/api/mobile/auth/login"), 401)

  test("rate limits, password cost and download speed use only server-side address tiers"):
    val listed = "192.0.2.2"
    val policy = trust(IsProxy.vpn, _.value == listed)
    def check(ip: String, headers: Headers, factor: Int, speed: Int, accepted: Int) =
      given RequestHeader = request("/login", ip).withHeaders(headers)
      val password = policy.passwordCost(summon[RequestHeader])
      assertEquals(Await.result(password, 5.seconds), factor)
      assertEquals(Await.result(policy.throttle(MaxPerSecond(30)), 5.seconds), MaxPerSecond(speed))
      val budget =
        policy.rateLimit(credits = 6, duration = 1.minute, key = "ip.trust.test", enforce = RateLimit.Yes)
      def hit() = waitFor(budget(fuccess(429))(fuccess(200)))
      (0 until accepted).foreach(_ => assertEquals(hit(), 200))
      assertEquals(hit(), 429)
    check("192.0.2.1", Headers(), 6, 10, 2)
    check("192.0.2.1", Headers("X-Ip-Tier" -> "2"), 6, 10, 2)
    check(listed, Headers(), 1, 30, 6)
    check(listed, Headers("X-Ip-Tier" -> "1"), 1, 30, 6)
