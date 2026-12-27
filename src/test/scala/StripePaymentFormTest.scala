package lila.plan

import play.api.libs.json.Json
import play.api.libs.typedmap.TypedMap
import play.api.mvc.*
import play.api.mvc.request.{ RemoteConnection, RequestFactory, RequestTarget }

class StripePaymentFormTest extends munit.FunSuite:
  import PaymentUpdateBrowser.{ submission, Submission }
  import Submission.*

  private val path = routes.Plan.updatePayment.url
  private val id = StripeSessionId("cs_fixture")
  private val fields = Map("session" -> Seq(id.value), "confirmPayment" -> Seq("fixture-proof"))

  private def request(
      body: AnyContent,
      method: String = "POST",
      query: Map[String, Seq[String]] = Map.empty,
      origin: String = "https://example.org"
  ) = RequestFactory.plain.createRequest(
    RemoteConnection("127.0.0.1", true, None),
    method,
    RequestTarget(path, path, query),
    "HTTP/1.1",
    Headers("Origin" -> origin),
    TypedMap.empty,
    body
  )

  test("the original checkout button and legacy confirmation share the existing POST"):
    assertEquals(path, "/patron/stripe/update-payment")
    assertEquals(routes.Plan.updatePayment.method, "POST")
    assertEquals(routes.Plan.updatePaymentCallback.url, path)
    assertEquals(routes.Plan.updatePaymentCallback.method, "GET")
    assertEquals(submission(request(AnyContentAsEmpty)), Start)
    // Play parses the existing checkout XHR without a content type as an empty raw buffer.
    val raw = RawBuffer(1024, play.api.libs.Files.SingletonTemporaryFileCreator)
    assertEquals(submission(request(AnyContentAsRaw(raw))), Start)
    val form = AnyContentAsFormUrlEncoded(fields)
    assertEquals(submission(request(form)), Confirm(id, "fixture-proof"))
    val csrf = lila.security.CSRFRequestHandler(lila.core.config.BaseUrl("https://example.org"))
    assert(csrf.check(request(form)))
    assert(!csrf.check(request(form, origin = "https://elsewhere.invalid")))

  test("a confirmation requires a single session and approval in the submitted form"):
    val form = AnyContentAsFormUrlEncoded(fields)
    assertEquals(submission(request(form, method = "GET")), Invalid)
    assertEquals(submission(request(AnyContentAsEmpty, query = fields)), Invalid)
    assertEquals(submission(request(form, query = fields)), Invalid)
    assertEquals(submission(request(AnyContentAsJson(Json.toJson(fields)))), Invalid)
    for key <- fields.keys do
      assertEquals(submission(request(AnyContentAsFormUrlEncoded(fields - key))), Invalid)
      val duplicate = fields.updated(key, fields(key) ++ fields(key))
      assertEquals(submission(request(AnyContentAsFormUrlEncoded(duplicate))), Invalid)
