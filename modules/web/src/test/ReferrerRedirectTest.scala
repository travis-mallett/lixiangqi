package lila.web

import play.api.mvc.Call
import lila.core.config.BaseUrl

class ReferrerRedirectTest extends munit.FunSuite:

  def r = new ReferrerRedirect(BaseUrl("https://lixiangqi.org"))
  def valid(ref: String) = r.valid(ref).map(_.value)

  test("be valid"):
    assertEquals(valid("/tournament"), Some("https://lixiangqi.org/tournament"))
    assertEquals(valid("/@/neio"), Some("https://lixiangqi.org/@/neio"))
    assertEquals(valid("/@/Neio"), Some("https://lixiangqi.org/@/Neio"))
    assertEquals(valid("/"), Some("https://lixiangqi.org/"))
    assertEquals(valid("https://lixiangqi.org/tournament"), Some("https://lixiangqi.org/tournament"))
    assertEquals(
      valid("https://lixiangqi.org/?a_a=b-b&C[]=#hash"),
      Some("https://lixiangqi.org/?a_a=b-b&C[]=#hash")
    )
    assertEquals(valid("/api"), Some("https://lixiangqi.org/api"))
    assertEquals(valid("/something/api/something"), Some("https://lixiangqi.org/something/api/something"))

  test("be invalid"):
    assertEquals(valid(""), None)
    assertEquals(valid("//foo.lixiangqi.org"), None)
    assertEquals(valid("ftp://lixiangqi.org/tournament"), None)
    assertEquals(valid("https://evil.com"), None)
    assertEquals(valid("https://evil.com/foo"), None)
    assertEquals(valid("//evil.com"), None)
    assertEquals(valid("//lixiangqi.org.evil.com"), None)
    assertEquals(valid("/\t/evil.com"), None)
    assertEquals(valid("/ /evil.com"), None)
    assertEquals(valid("http://lixiangqi.org/"), None) // downgrade to http
    assertEquals(valid("/login"), None)
    assertEquals(valid("/account/personal-data"), None)
    assertEquals(valid("/api/games/user/Cammy"), None)
    assertEquals(valid("/api/broadcast/abcdefgh"), None)
    assertEquals(valid("https://lixiangqi.org/api/broadcast/abcdefgh"), None)
    assertEquals(valid("https://lixiangqi.org/something.pgn"), None)
    assertEquals(valid("https://lixiangqi.org/swiss/abcdefgh.trf"), None)
    assertEquals(valid("https://lixiangqi.org/games/export/Cammy"), None)

  test("check the parsed path for return loops"):
    List(
      "/login?as=guest",
      "/zh/signup#join",
      "/eng/mobile/",
      "https://lixiangqi.org/login",
      "https://lixiangqi.org/fr/signup?referrer=/login",
      "/study/../mobile"
    ).foreach: ref =>
      assertEquals(valid(ref), None, ref)
    assertEquals(valid("/@/login"), Some("https://lixiangqi.org/@/login"))
    assertEquals(valid("/study?next=/login"), Some("https://lixiangqi.org/study?next=/login"))

  test("only the configured origin is a valid return destination"):
    assertEquals(valid("https://lixiangqi.org:8080/study"), None)
    assertEquals(valid("https://name@lixiangqi.org/study"), None)
    val local = ReferrerRedirect(BaseUrl("http://localhost:9663"))
    assertEquals(local.valid("/study").map(_.value), Some("http://localhost:9663/study"))
    assertEquals(local.valid("http://localhost:9664/study"), None)

  test("form redirects preserve local paths, encoded queries and fragments"):
    val fallback = Call("GET", "/fallback")
    List(
      "/",
      "/login",
      "/puzzle",
      "/team/requests",
      "/report/list/comm?page=2&filter=a%2Bb#review",
      "/local/path?x=1&next=%2Faccount%2Fprofile"
    ).foreach: path =>
      assertEquals(r.safePathOr(path, fallback), path)

  test("form redirects require a single leading slash and a well-formed path"):
    val fallback = Call("GET", "/fallback")
    List(
      "",
      "relative",
      "https://lixiangqi.org/puzzle",
      "https://elsewhere.invalid",
      "http://elsewhere.invalid",
      "//elsewhere.invalid",
      "/\\elsewhere.invalid",
      "/\t/elsewhere.invalid",
      "/%2Felsewhere.invalid",
      "/%5celsewhere.invalid",
      "/%0d%0a/elsewhere.invalid",
      "/valid\r\n",
      "/malformed%",
      "javascript:void(0)"
    ).foreach: path =>
      assertEquals(r.safePathOr(path, fallback), fallback.url, path)

  test("only return to navigable local GET paths"):
    assertEquals(r.returnPath("GET", "/account/profile"), Some("/account/profile"))
    assertEquals(r.returnPath("POST", "/account/profile"), None)
    assertEquals(r.returnPath("GET", "/account/personal-data"), None)
    assertEquals(r.returnPath("GET", "/login"), None)
    assertEquals(r.returnPath("GET", "//elsewhere.test"), None)
