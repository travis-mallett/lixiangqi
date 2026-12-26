package lila.security

import play.api.libs.typedmap.TypedMap
import play.api.mvc.Headers
import play.api.mvc.request.{ RemoteConnection, RequestFactory, RequestTarget }

import lila.core.config.BaseUrl

class CSRFRequestHandlerTest extends munit.FunSuite:
  private val origin = "https://club.test"
  private val handler = CSRFRequestHandler(BaseUrl(origin))
  private val cookie = "Cookie" -> "__Host-lila2=fixture"
  private val xhr = "X-Requested-With" -> "XMLHttpRequest"
  private val same = "Sec-Fetch-Site" -> "same-origin"

  private def request(method: String, headers: (String, String)*) =
    RequestFactory.plain.createRequestHeader(
      RemoteConnection("127.0.0.1", true, None),
      method,
      RequestTarget("/", "/", Map.empty),
      "HTTP/1.1",
      Headers(headers*),
      TypedMap.empty
    )

  test("a mutation requires agreement from every supplied browser signal"):
    val expected = "Origin" -> origin
    List("POST", "PUT", "DELETE", "PATCH").foreach: method =>
      List(
        "http://localhost",
        "http://localhost:3000",
        "capacitor://localhost",
        "ionic://localhost",
        "http://club.test",
        "https://wiki.club.test",
        "http://sub.club.test",
        "https://club.test:9443",
        "https://other.test/https://club.test",
        "null",
        ""
      ).foreach: other =>
        assert(!handler.check(request(method, cookie, xhr, "Origin" -> other, same)), other)
      List("same-site", "cross-site", "none", "").foreach: site =>
        assert(!handler.check(request(method, cookie, xhr, expected, "Sec-Fetch-Site" -> site)))
      assert(!handler.check(request(method, cookie, expected, expected)))
      assert(!handler.check(request(method, cookie, same, same)))
      assert(handler.check(request(method, cookie, expected)))
      assert(handler.check(request(method, cookie, same)))
      assert(handler.check(request(method, cookie, expected, same, xhr)))

  test("no browser cookie can rely on the XHR marker or a bearer header for origin validation"):
    List("lila2=fixture", "__Host-lila2=fixture", "other=fixture").foreach: value =>
      val header = "Cookie" -> value
      assert(!handler.check(request("POST", header)))
      assert(!handler.check(request("POST", header, xhr)))
      assert(!handler.check(request("POST", header, xhr, "Authorization" -> "Bearer fixture")))
    assert(handler.check(request("POST", xhr)))
    assert(!handler.check(request("POST", xhr, "Origin" -> "https://other.test")))
    List("GET", "HEAD", "OPTIONS").foreach: method =>
      assert(handler.check(request(method, cookie)))

  test("local development accepts only the configured scheme, host and port"):
    val dev = CSRFRequestHandler(BaseUrl("http://localhost:9663/"))
    assert(dev.check(request("POST", cookie, "Origin" -> "http://localhost:9663")))
    assert(!dev.check(request("POST", cookie, "Origin" -> "http://localhost:9664")))
