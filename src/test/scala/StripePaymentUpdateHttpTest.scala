package lila.plan

import com.sun.net.httpserver.HttpServer
import java.net.{ InetSocketAddress, URLDecoder }
import java.nio.charset.StandardCharsets.UTF_8
import java.util.Currency
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.atomic.AtomicBoolean
import org.apache.pekko.actor.ActorSystem
import org.apache.pekko.stream.Materializer
import play.api.http.SecretConfiguration
import play.api.libs.crypto.DefaultCookieSigner
import play.api.libs.json.Json
import play.api.libs.ws.ahc.StandaloneAhcWSClient
import scala.collection.concurrent.TrieMap
import scala.concurrent.{ Await, Future }
import scala.jdk.CollectionConverters.*

import lila.core.config.Secret
import lila.core.id.SessionId

class StripePaymentUpdateHttpTest extends munit.FunSuite:
  test("parallel checkouts have independent session proofs and retry only their own payment update"):
    val customer = StripeCustomerId("cus_fixture")
    val subscription = StripeSubscription(
      "sub_fixture",
      StripeItem("item", StripePrice("monthly", StripeAmount(500), Currency.getInstance("USD"))),
      customer,
      cancel_at_period_end = false,
      "active",
      None,
      None
    )
    val owner = StripeCustomer(customer, None, StripeSubscriptions(List(subscription)))
    val signer = DefaultCookieSigner(SecretConfiguration("fixture-signing-key"))
    val user = UserId("fixtureuser")
    val login = SessionId("private-browser-session")
    val browser = PaymentUpdateBrowser(signer, user, login)
    val checkouts = TrieMap.empty[String, Map[String, String]]
    val writes = new ConcurrentLinkedQueue[(String, String, String)]
    val applied = TrieMap.empty[String, String]
    val defaults = TrieMap.empty[String, String]
    val replaced = new AtomicBoolean(false)
    val customerPath = "/customers/cus_fixture"
    val subscriptionPath = "/subscriptions/sub_fixture"
    val ready = new AtomicBoolean(false)
    val failSubscription = new AtomicBoolean(true)
    val server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0)
    server.createContext(
      "/",
      exchange =>
        val path = exchange.getRequestURI.getPath
        val form = new String(exchange.getRequestBody.readAllBytes(), UTF_8)
          .split('&')
          .iterator
          .collect:
            case entry if entry.contains("=") =>
              val fields = entry.split("=", 2)
              URLDecoder.decode(fields(0), UTF_8) -> URLDecoder.decode(fields(1), UTF_8)
        val data = form.toMap
        val (status, json) = path match
          case path if path == customerPath && exchange.getRequestMethod == "GET" =>
            val item = Json.obj(
              "id" -> subscription.item.id,
              "price" -> Json.obj("product" -> "monthly", "unit_amount" -> 500, "currency" -> "usd")
            )
            val active = Json.obj(
              "id" -> (if replaced.get() then "sub_replacement" else subscription.id),
              "items" -> Json.obj("data" -> List(item)),
              "customer" -> customer.value,
              "cancel_at_period_end" -> false,
              "status" -> "active",
              "default_payment_method" -> defaults.get(subscriptionPath)
            )
            200 -> Json.obj(
              "id" -> customer.value,
              "subscriptions" -> Json.obj("data" -> List(active)),
              "invoice_settings" -> Json.obj("default_payment_method" -> defaults.get(customerPath))
            )
          case "/checkout/sessions" =>
            val id = "cs_fixture_" + (checkouts.size + 1)
            checkouts.put(id, data)
            200 -> Json.obj("id" -> id)
          case s"/checkout/sessions/$id" =>
            val checkout = checkouts(id)
            200 -> Json.obj(
              "id" -> id,
              "mode" -> checkout("mode"),
              "status" -> (if ready.get() then "complete" else "open"),
              "expires_at" -> (nowInstant.getEpochSecond + 600),
              "customer" -> checkout("customer"),
              "client_reference_id" -> checkout.get("client_reference_id"),
              "setup_intent" -> Json.obj(
                "status" -> "succeeded",
                "customer" -> customer.value,
                "metadata" -> (Json.obj(
                  "subscription_id" -> checkout("setup_intent_data[metadata][subscription_id]")
                ) ++ checkout
                  .get("setup_intent_data[metadata][payment_update]")
                  .fold(Json.obj())(version => Json.obj("payment_update" -> version))),
                "payment_method" -> s"pm_$id"
              )
            )
          case _ =>
            val method =
              data.get("invoice_settings[default_payment_method]").orElse(data.get("default_payment_method"))
            val key = exchange.getRequestHeaders.getFirst("Idempotency-Key")
            writes.add((path, key, method.getOrElse("")))
            // The interruption occurs before the subscription request reaches the provider.
            // Repeated successful keys return the original result without a second mutation.
            val fail = path.startsWith("/subscriptions/") && failSubscription.getAndSet(false)
            if !fail && applied.putIfAbsent(key, method.get).isEmpty then defaults.put(path, method.get)
            (if fail then 503 else 200) -> Json.obj()
        val bytes = Json.stringify(json).getBytes(UTF_8)
        exchange.getResponseHeaders.set("Content-Type", "application/json")
        exchange.sendResponseHeaders(status, bytes.length)
        exchange.getResponseBody.write(bytes)
        exchange.close()
    )
    server.start()
    given system: ActorSystem = ActorSystem("payment-updates")
    given Executor = system.dispatcher
    given Scheduler = system.scheduler
    given Materializer = Materializer(system)
    given lila.core.i18n.Translator = lila.i18n.Translator
    given play.api.Mode = play.api.Mode.Test
    val ws = StandaloneAhcWSClient()
    def await[A](future: Fu[A]): A = Await.result(future, 10.seconds)
    try
      val client = StripeClient(
        ws,
        StripeClient.Config(
          s"http://127.0.0.1:${server.getAddress.getPort}",
          "",
          Secret("fixture"),
          ProductIds("", "", "")
        )
      )
      val updates = StripePaymentUpdates(client, new lila.memo.CacheApi)
      val urls = NextUrls(Url("https://example.org/cancel"), Url("https://example.org/return"))
      val ids = await(
        Future.sequence(List.fill(2)(client.createPaymentUpdateSession(subscription, browser, urls)))
      ).map(_.id)
      val first = ids.head
      val second = ids.last
      assertNotEquals(first, second)
      val proofs = checkouts.values.map(_("client_reference_id")).toSet
      assertEquals(proofs.size, 2)
      assert(proofs.forall(ref => !ref.contains(user.value) && !ref.contains(login.value)))
      import PaymentUpdateResult.*
      def complete(id: StripeSessionId, viewer: PaymentUpdateBrowser = browser) =
        updates.complete(owner, id, viewer).map(_ == Done)
      val otherUser = PaymentUpdateBrowser(signer, UserId("someoneelse"), login)
      val otherSession = PaymentUpdateBrowser(signer, user, SessionId("another-browser"))
      assert(!await(complete(first)))
      ready.set(true)
      assert(!await(complete(first, otherUser)))
      assert(!await(complete(first, otherSession)))
      assert(writes.isEmpty)
      intercept[StripeClient.StatusException](await(complete(first)))
      assertEquals(writes.size(), 2)
      assert(
        await(Future.sequence(List(complete(first), complete(first), complete(second)))).forall(identity)
      )
      assert(await(complete(second)))
      assert(!await(complete(first, otherSession)))
      assert(!await(complete(second, otherUser)))
      def calls(id: String) = List(
        ("/customers/cus_fixture", s"cus-$id", s"pm_$id"),
        ("/subscriptions/sub_fixture", s"sub-$id", s"pm_$id")
      )
      assertEquals(writes.asScala.toList, calls(first.value) ++ calls(first.value) ++ calls(second.value))
      def bothMatch(id: StripeSessionId): Unit =
        assertEquals(defaults(customerPath), s"pm_${id.value}")
        assertEquals(defaults(subscriptionPath), s"pm_${id.value}")
      bothMatch(second)

      // The previous release wrote no idempotency keys. An older return can look unused
      // even after a different payment method has been selected.
      val previous = StripeSessionId("cs_fixture_started_before_rollout")
      val legacy =
        checkouts(first.value) - "client_reference_id" - "setup_intent_data[metadata][payment_update]"
      checkouts.put(previous.value, legacy)
      val earlier = StripeSessionId("cs_fixture_another_old_session")
      checkouts.put(earlier.value, legacy)
      val before = writes.size()
      val proof = await(updates.complete(owner, previous, browser)) match
        case ConfirmLegacy(value) => value
        case other => fail(s"Expected an explicit confirmation, got $other")
      val approval = Some(proof)
      assertEquals(await(updates.complete(owner, previous, browser)), ConfirmLegacy(proof))
      assertEquals(await(updates.complete(owner, previous, otherSession, approval)), Rejected)
      assertEquals(await(updates.complete(owner, previous, otherUser, approval)), Rejected)
      assertEquals(await(updates.complete(owner, earlier, browser, approval)), Rejected)
      assertEquals(await(updates.complete(owner, second, browser, approval)), Rejected)
      val changed = owner.copy(subscriptions = StripeSubscriptions(List(subscription.copy(id = "sub_new"))))
      assertEquals(await(updates.complete(changed, previous, browser, approval)), Rejected)
      val different = owner.copy(id = StripeCustomerId("cus_different"))
      assertEquals(await(updates.complete(different, previous, browser)), Rejected)
      assertEquals(await(updates.complete(different, previous, browser, approval)), Rejected)
      ready.set(false)
      assertEquals(await(updates.complete(owner, previous, browser, approval)), Rejected)
      ready.set(true)
      bothMatch(second)
      assertEquals(writes.size(), before)
      assertEquals(await(updates.complete(owner, previous, browser, approval)), Done)
      assertEquals(await(updates.complete(owner, previous, browser, approval)), Done)
      assertEquals(await(updates.complete(owner, previous, browser)), Done)
      assertEquals(writes.size(), before + 2)
      bothMatch(previous)

      def create() = await(client.createPaymentUpdateSession(subscription, browser, urls)).id
      val interrupted = create()
      failSubscription.set(true)
      intercept[StripeClient.StatusException](await(complete(interrupted)))
      assertEquals(defaults(customerPath), s"pm_${interrupted.value}")
      assertEquals(defaults(subscriptionPath), s"pm_${previous.value}")
      val newer = create()
      assert(await(complete(newer)))
      bothMatch(newer)
      assert(await(complete(interrupted)))
      bothMatch(newer)
      val restarted = StripePaymentUpdates(client, new lila.memo.CacheApi)
      assertEquals(await(restarted.complete(owner, interrupted, browser)), Done)
      assertEquals(await(restarted.complete(owner, newer, browser)), Done)
      assertEquals(await(restarted.complete(owner, previous, browser)), ConfirmLegacy(proof))
      bothMatch(newer)
      assert(!applied.contains(s"sub-${interrupted.value}"))

      val inactive = create()
      replaced.set(true)
      assert(!await(complete(inactive)))
      assertEquals(defaults(subscriptionPath), s"pm_${newer.value}")
      assert(!applied.contains(s"sub-${inactive.value}"))
    finally
      ws.close()
      Await.result(system.terminate(), 10.seconds)
      server.stop(0)
