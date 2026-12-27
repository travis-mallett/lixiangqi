package lila.plan

import java.util.Currency
import play.api.http.SecretConfiguration
import play.api.libs.crypto.DefaultCookieSigner
import play.api.libs.json.*

import lila.core.id.SessionId

class StripePaymentUpdateTest extends munit.FunSuite:
  import JsonHandlers.stripe.given

  private val now = nowInstant
  private val id = StripeSessionId("cs_test_checkout")
  private val customer = StripeCustomerId("cus_owner")
  private val sub = StripeSubscription(
    "sub_current",
    StripeItem("item", StripePrice("monthly", StripeAmount(500), Currency.getInstance("USD"))),
    customer,
    cancel_at_period_end = false,
    "active",
    None,
    None
  )
  private val owner = StripeCustomer(customer, None, StripeSubscriptions(List(sub)))
  private val signer = DefaultCookieSigner(SecretConfiguration("fixture-signing-key"))
  private val user = UserId("owner")
  private val login = SessionId("fixture-browser")
  private val browser = PaymentUpdateBrowser(signer, user, login)
  private val reference = browser.issue()
  private val intent = Json.obj(
    "status" -> "succeeded",
    "customer" -> customer.value,
    "metadata" -> Json.obj("subscription_id" -> sub.id, "payment_update" -> PaymentUpdateBrowser.version),
    "payment_method" -> "pm_card"
  )
  private val session = Json.obj(
    "id" -> id.value,
    "mode" -> "setup",
    "status" -> "complete",
    "expires_at" -> (now.getEpochSecond + 300),
    "customer" -> customer.value,
    "client_reference_id" -> reference,
    "setup_intent" -> intent
  )
  private def update(data: JsObject, current: PaymentUpdateBrowser = browser, user: StripeCustomer = owner) =
    data.as[StripeSessionWithIntent].paymentUpdate(id, user, current, now)

  test("the completed checkout belongs to this browser, customer and active subscription"):
    assertEquals(update(session), Some(sub -> "pm_card"))
    assertEquals(update(session, PaymentUpdateBrowser(signer, user, SessionId("other"))), None)
    assertEquals(update(session, PaymentUpdateBrowser(signer, UserId("other"), login)), None)
    assertEquals(update(session - "client_reference_id"), None)
    val unknown =
      intent + ("metadata" -> Json.obj("subscription_id" -> sub.id, "payment_update" -> "unknown"))
    assertEquals(update(session + ("setup_intent" -> unknown)), None)
    val anotherPurpose = signer.sign("some-other-action")
    assertEquals(
      update(session + ("client_reference_id" -> JsString(reference.take(33) + anotherPurpose))),
      None
    )
    for value <- List("", "short", reference + "x", "x" * 201) do
      assertEquals(update(session + ("client_reference_id" -> JsString(value))), None)
    assertEquals(update(session, user = owner.copy(id = StripeCustomerId("cus_other"))), None)
    assertEquals(update(session, user = owner.copy(subscriptions = StripeSubscriptions(Nil))), None)
    for field <- List(
        "id" -> JsString("cs_test_another"),
        "customer" -> JsString("cus_other"),
        "customer" -> JsNull,
        "setup_intent" -> JsNull,
        "mode" -> JsString("payment"),
        "status" -> JsString("open"),
        "expires_at" -> JsNumber(now.getEpochSecond)
      )
    do assertEquals(update(session + field), None, field._1)

  test("a different or incomplete SetupIntent cannot supply a payment method"):
    for field <- List(
        "status" -> JsString("processing"),
        "customer" -> JsString("cus_other"),
        "metadata" -> Json.obj(),
        "metadata" -> Json.obj("subscription_id" -> "sub_replaced"),
        "payment_method" -> JsNull,
        "payment_method" -> JsString("")
      )
    do assertEquals(update(session + ("setup_intent" -> (intent + field))), None, field._1)

  test("an in-flight checkout without a browser reference still requires matching ownership and expiry"):
    val legacy = intent + ("metadata" -> Json.obj("subscription_id" -> sub.id))
    val issued = (session - "client_reference_id") + ("setup_intent" -> legacy)
    assertEquals(update(issued), Some(sub -> "pm_card"))
    assertEquals(update(session + ("setup_intent" -> legacy)), None)
    assertEquals(update(issued + ("customer" -> JsString("cus_other"))), None)
    assertEquals(update(issued + ("expires_at" -> JsNumber(now.getEpochSecond))), None)

  test("a checkout identifier is one path segment"):
    assertEquals(StripeSessionId.fromCallback(id.value), Some(id))
    List("", "cs_", "cs_test/id", "cs_x?expand=1", "cs_x#fragment", "cs_" + "a" * 249).foreach: value =>
      assertEquals(StripeSessionId.fromCallback(value), None)
