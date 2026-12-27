package lila.security

import play.api.Mode
import play.api.http.{ HttpConfiguration, SecretConfiguration, SessionConfiguration }
import play.api.libs.crypto.DefaultCookieSigner
import play.api.libs.typedmap.TypedMap
import play.api.mvc.*
import play.api.mvc.request.*
import lila.core.config.*
import lila.core.id.SessionId

class SessionCookieTest extends munit.FunSuite:
  private val web = NetConfig(
    NetDomain("local.test:9663"),
    NetDomain("local.test"),
    BaseUrl("https://local.test:9663"),
    AssetDomain("local.test"),
    AssetBaseUrl("https://local.test"),
    false,
    "Test",
    List("local.test:9664"),
    Nil,
    false,
    RateLimit.No,
    EmailAddress("test@example.org"),
    false
  )
  private val config = HttpConfiguration(secret = SecretConfiguration("fixture-session-key"))
  private val signer = DefaultCookieSigner(config.secret)
  private val baker =
    LegacySessionCookieBaker(SessionConfiguration(cookieName = "lila2", maxAge = Some(90.days)), signer)
  private val requests = DefaultRequestFactory(
    DefaultCookieHeaderEncoding(config.cookies),
    baker,
    LegacyFlashCookieBaker(config.flash, config.secret, signer)
  )
  private val cookies = LilaCookie(baker, web)(using Mode.Test)

  private def req(values: Cookie*) = requests.createRequestHeader(
    RemoteConnection("127.0.0.1", true, None),
    "GET",
    RequestTarget("/", "/", Map.empty),
    "HTTP/1.1",
    Headers("sessionId" -> "header", "Cookie" -> values.map(c => s"${c.name}=${c.value}").mkString("; ")),
    TypedMap.empty
  )
  private def legacy(session: Session) = baker.encodeAsCookie(session)
  private val remembered = legacy(Session(Map("sessionId" -> "existing", "sid" -> "guest")))

  test("existing Play signatures authenticate under both cookie names"):
    val value = "dafeccbf584ff54ea44d9d23b0ded3074a7327bc-sessionId=existing&sid=guest"
    assertEquals(remembered.value, value)
    List("lila2", "__Host-lila2").foreach: name =>
      val request = cookies.readSession(req(Cookie(name, value)))
      assertEquals(SecurityApi.reqSessionId(request), Some(SessionId("existing")))
      assertEquals(request.session.get("sid"), Some("guest"))

  test("session data comes only from Play cookies, including the existing domain cookie"):
    assertEquals(SecurityApi.reqSessionId(req()), None)
    assertEquals(SecurityApi.reqSessionId(req(remembered)), Some(SessionId("existing")))
    assertEquals(SecurityApi.reqSessionId(req(legacy(Session(Map("sessionId" -> "TOK-other"))))), None)
    val migrated = cookies.migrate(req(remembered), Results.Ok)
    val fresh = migrated.newCookies.find(_.name == "__Host-lila2").get
    assert(fresh.secure && fresh.httpOnly && fresh.domain.isEmpty && fresh.path == "/")
    assertEquals(fresh.maxAge, Some(90.days.toSeconds.toInt))
    assertEquals(fresh.value, remembered.value)
    assert(
      migrated.newCookies.exists(c =>
        c.name == "lila2" && c.domain.contains("local.test") && c.maxAge.contains(0)
      )
    )
    assertEquals(cookies.readSession(req(fresh)).session, req(remembered).session)

  test("the host session always wins and migration never replaces a new login or persists a temporary login"):
    val temporary = legacy(Session(Map("sessionId" -> "temporary", "noRemember" -> "1")))
    val migrated = cookies.migrate(req(temporary), Results.Ok)
    val host = migrated.newCookies.find(_.name == "__Host-lila2").get
    assertEquals(host.maxAge, None)
    assertEquals(
      SecurityApi.reqSessionId(cookies.readSession(req(remembered, host))),
      Some(SessionId("temporary"))
    )
    val logout = cookies.newSession(using req(remembered))
    assertEquals(SecurityApi.reqSessionId(cookies.readSession(req(logout, remembered))), None)
    val result = cookies.migrate(req(remembered), Results.Ok.withCookies(logout))
    assertEquals(result.newCookies.filter(_.name == host.name).toList, List(logout))

  test("host scope follows every socket address and production always sets Secure"):
    def issued(cfg: NetConfig, mode: Mode) =
      LilaCookie(baker, cfg)(using mode).makeSessionId(using req())
    val http = web.copy(baseUrl = BaseUrl("http://local.test:9663"))
    assertEquals(issued(http, Mode.Prod).name, "__Host-lila2")
    val dev = issued(http, Mode.Dev)
    assert(!dev.secure && dev.domain.isEmpty && dev.name == "lila2")
    List(
      web.copy(socketDomains = List("socket.local.test")),
      web.copy(socketAlts = List("socket.local.test"))
    ).foreach: cfg =>
      val session = issued(cfg, Mode.Test)
      assert(session.secure && session.domain.contains("local.test") && session.name == "lila2")

  test("provider and verification bindings stay on one secure host"):
    List(ExternalLogin.cookie, StepUpAuth.linkCookie, BrowserBinding("tts")).foreach: binding =>
      val issued = binding.make("value")
      assert(issued.name.startsWith("__Host-") && issued.secure && issued.httpOnly && issued.domain.isEmpty)
      assertEquals(issued.path, "/")
      assertEquals(issued.maxAge, Some(600))
      assert(binding.discard.secure && binding.discard.domain.isEmpty && binding.discard.name == issued.name)
