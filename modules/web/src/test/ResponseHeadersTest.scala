package lila.web

import play.api.libs.typedmap.TypedMap
import play.api.mvc.Headers
import play.api.mvc.request.{ RemoteConnection, RequestFactory, RequestTarget }

import lila.common.HTTPRequest

class ResponseHeadersTest extends munit.FunSuite:
  private val headers = new ResponseHeaders {}

  test("an app origin never turns a web page into an API endpoint"):
    List(
      "http://localhost",
      "http://localhost:3000",
      "https://wiki.club.test",
      "http://club.test",
      "https://club.test",
      "capacitor://localhost"
    ).foreach: origin =>
      def preflight(path: String) = RequestFactory.plain.createRequestHeader(
        RemoteConnection("127.0.0.1", true, None),
        "OPTIONS",
        RequestTarget(path, path, Map.empty),
        "HTTP/1.1",
        Headers("Origin" -> origin),
        TypedMap.empty
      )
      assert(!HTTPRequest.isApi(preflight("/account/kid")))
      assert(HTTPRequest.isApi(preflight("/api/account")))

  test("API clients can authorize requests without credentialed browser CORS"):
    val cors = headers.apiCorsHeaders.toMap
    assertEquals(cors("Access-Control-Allow-Origin"), "*")
    assert(!cors.contains("Access-Control-Allow-Credentials"))
    val allowed = cors("Access-Control-Allow-Headers").toLowerCase.split(", ").toSet
    assert(allowed.contains("authorization"))
    assert(!allowed.contains("sessionid"))
    assert(!allowed.contains("x-requested-with"))
