package lila.web

import play.api.mvc.Results

import lila.core.config.{ AssetDomain, BaseUrl, ImageGetOrigin }
import lila.ui.Nonce

final class BrowserHeadersTest extends munit.FunSuite:
  private val asset = AssetDomain("assets.club.test")
  private val pictures = ImageGetOrigin("https://media.club.test")
  private val headers = BrowserHeaders(BaseUrl("https://club.test"), asset, pictures)
  private val page = ContentSecurityPolicy.page(asset, pictures, List("wss://socket.club.test"))
  private val html = Results.Ok("test").as("text/html; charset=utf-8")
  private val csp = "Content-Security-Policy"

  private object writer extends ResponseWriter
  import writer.rendered

  private def document(policy: lila.ui.ContentSecurityPolicy) =
    lila.ui.RenderedPage("test", ContentSecurityPolicy.render(policy), "vi-VN")

  test("choosing one of two rendered pages keeps its own nonce and resource policy"):
    val first = document(page.withNonce(Nonce("one")).withTurnstile.withWebAssembly)
    val second = document(page.withNonce(Nonce("two")))
    val meta = first.policy.meta
    val result = headers(Results.Ok.rendered(first)).header.headers
    assertEquals(result("Content-Language"), "vi-VN")
    val value = result(csp)
    assertEquals(value, meta + " frame-ancestors 'self';")
    assert(!meta.contains("frame-ancestors"))
    List(
      "object-src 'none'",
      "form-action 'self'",
      "base-uri 'none'",
      "'nonce-one'",
      "'unsafe-eval'",
      "wss://socket.club.test",
      "https://challenges.cloudflare.com",
      "https://media.club.test",
      "assets.club.test",
      "https://i.ytimg.com",
      "https://*.hdslb.com"
    ).foreach(x => assert(value.contains(x), x))
    assertEquals(result("X-Frame-Options"), "SAMEORIGIN")
    assert(headers(Results.BadRequest.rendered(second)).header.headers(csp).contains("nonce-two"))

  test("only a rendered embed may be framed off site"):
    List(ContentSecurityPolicy.embed(asset, pictures), page.forEmbed).foreach: policy =>
      val result = headers(Results.Ok.rendered(document(policy))).header.headers
      assert(!result.contains("X-Frame-Options"))
      assert(result(csp).contains("frame-ancestors *;"))
      assert(result(csp).contains("object-src 'none';"))
      assert(result(csp).contains("base-uri 'none';"))
      assert(!policy.imgSrc.exists(Set("*", "https:")))
    List(html, Results.NotFound("missing").as("text/html")).foreach: response =>
      val result = headers(response).header.headers
      assertEquals(result("X-Frame-Options"), "SAMEORIGIN")
      assert(result(csp).contains("frame-ancestors 'self';"))

  test("the authorization form can finish on the registered client"):
    val consent = document(page.withOAuthRedirect)
    assert(!consent.policy.meta.contains("form-action"))
    assert(!headers(Results.Ok.rendered(consent)).header.headers(csp).contains("form-action"))
    assertEquals(page.formAction, List("'self'"))
    val providerForm = ContentSecurityPolicy.render(page.withLoginProviders).meta
    assert(providerForm.contains("form-action 'self' https://accounts.google.com"))
    List("oauth.zaloapp.com", "lichess.org", "lishogi.org", "www.pychess.org").foreach: host =>
      assert(providerForm.contains(s"https://$host"))
    assert(ContentSecurityPolicy.render(page).meta.contains("form-action 'self';"))

  test("only the appearance picker needs to preview an arbitrary HTTPS image"):
    assert(ContentSecurityPolicy.withBackground(page, true, None).imgSrc.contains("https:"))
    val fixed =
      ContentSecurityPolicy.withBackground(page, false, Some("https://media.example:8443/a.png?x=test"))
    assert(!fixed.imgSrc.exists(Set("*", "https:")))
    assert(fixed.imgSrc.contains("https://media.example:8443"))
    assertEquals(ContentSecurityPolicy.withBackground(page, false, Some("/assets/test.png")), page)

  test("global response headers cover redirects, JSON, errors and assets and preserve stricter policies"):
    List(
      Results.NoContent,
      Results.Redirect("/"),
      Results.BadRequest("error"),
      Results.Ok("{}").as("application/json")
    ).foreach: response =>
      val h = headers(response).header.headers
      assertEquals(h("X-Content-Type-Options"), "nosniff")
      assertEquals(h("Referrer-Policy"), "strict-origin-when-cross-origin")
      assertEquals(h("Strict-Transport-Security"), "max-age=63072000; includeSubDomains")
      assert(!h.contains(csp))
    val existing = html.withHeaders("Referrer-Policy" -> "no-referrer", csp -> "default-src 'none'; sandbox")
    val result = headers(existing).header.headers
    assertEquals(result("Referrer-Policy"), "no-referrer")
    assertEquals(result(csp), "default-src 'none'; sandbox")
    assert(result("Permissions-Policy").contains("screen-wake-lock=(self)"))
    assert(
      !BrowserHeaders(BaseUrl("http://club.test"), asset, pictures)(html).header.headers
        .contains("Strict-Transport-Security")
    )

  test("scalatags escapes the policy and blind mode return path"):
    val path = "/a\"<test>&"
    val escaped = "/a&quot;&lt;test&gt;&amp;"
    val form = ui.layout.blindModeForm(path, true, "Off & on").render
    assert(form.contains(s"""name="redirect" value="$escaped""""), form)
    assert(form.contains("Off &amp; on"))
    assert(form.contains("blind-mode-tutorial"))
    assert(ui.layout.metaCsp(path).render.contains(s"""content="$escaped""""))
