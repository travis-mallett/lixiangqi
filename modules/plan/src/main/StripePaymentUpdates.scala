package lila.plan

import java.nio.charset.StandardCharsets.UTF_8
import java.security.MessageDigest
import play.api.libs.crypto.CookieSigner
import play.api.mvc.{ AnyContentAsEmpty, AnyContentAsFormUrlEncoded, AnyContentAsRaw, Request }

import lila.core.id.SessionId
import lila.memo.CacheApi

/** Use the authenticated browser login without sending it to Stripe or sharing a mutable cookie across tabs.
  */
final class PaymentUpdateBrowser(signer: CookieSigner, user: UserId, session: SessionId):
  private val nonceSize = 32

  private def reference(nonce: String): String =
    val proof = signer.sign(s"lixiangqi/stripe/update-payment/v1:${user.value}:${session.value}:$nonce")
    s"${nonce}_$proof"

  private[plan] def issue(): String = reference(scalalib.SecureRandom.nextString(nonceSize))

  private[plan] def confirmation(id: StripeSessionId): String =
    signer.sign(s"lixiangqi/stripe/confirm-payment/v1:${user.value}:${session.value}:${id.value}")

  private def same(expected: String, actual: String): Boolean =
    MessageDigest.isEqual(expected.getBytes(UTF_8), actual.getBytes(UTF_8))

  private[plan] def acceptsConfirmation(id: StripeSessionId, proof: String): Boolean =
    same(confirmation(id), proof)

  private[plan] def accepts(id: Option[String], version: Option[String]): Boolean = (id, version) match
    case (Some(value), Some(PaymentUpdateBrowser.version)) if value.size > nonceSize && value.size <= 200 =>
      same(reference(value.take(nonceSize)), value)
    // Only sessions started before the change lack both fields. Stripe expires them within 24 hours.
    case (None, None) => true
    case _ => false

object PaymentUpdateBrowser:
  private[plan] val version = "v1"
  private[plan] val confirmField = "confirmPayment"

  enum Submission:
    case Start, Invalid
    case Confirm(id: StripeSessionId, proof: String)

  // The existing checkout button posts an empty request. Only a submitted form can confirm a return.
  def submission(request: Request[?]): Submission =
    import Submission.*
    if request.method != "POST" || request.queryString.nonEmpty then Invalid
    else
      request.body match
        case AnyContentAsEmpty => Start
        case AnyContentAsRaw(raw) if raw.size == 0 => Start
        case AnyContentAsFormUrlEncoded(data) =>
          (data.get("session"), data.get(confirmField)) match
            case (Some(Seq(value)), Some(Seq(proof))) if proof.nonEmpty && proof.size <= 200 =>
              StripeSessionId.fromCallback(value).fold[Submission](Invalid)(Confirm(_, proof))
            case _ => Invalid
        case _ => Invalid

enum PaymentUpdateResult:
  case Done, Rejected
  case ConfirmLegacy(proof: String)

private[plan] final class StripePaymentUpdates(client: StripeClient, cache: CacheApi)(using
    Executor,
    Scheduler
):
  // Keep the two Stripe defaults in the same order when two tabs finish simultaneously.
  private val writes = scalalib.actor.AsyncActorSequencers[StripeCustomerId](
    maxSize = Max(4),
    expiration = 2.minutes,
    timeout = 1.minute,
    name = "plan.paymentUpdates",
    lila.mon.asyncActorMonitor.highCardinality
  )

  // Provider idempotency keys remain authoritative across restarts. Record only fully applied updates.
  private val completed = cache.notLoadingSync[StripeSessionId, Boolean](64, "plan.paymentUpdates.completed"):
    _.maximumSize(1024).expireAfterWrite(24.hours).build()

  def complete(
      owner: StripeCustomer,
      id: StripeSessionId,
      browser: PaymentUpdateBrowser,
      confirmation: Option[String] = None
  ): Fu[PaymentUpdateResult] =
    import PaymentUpdateResult.*
    writes(owner.id):
      client
        .getSession(id)
        .flatMap: session =>
          val legacy = session.exists(_.client_reference_id.isEmpty)
          session.flatMap(_.paymentUpdate(id, owner, browser, nowInstant)) match
            case None => fuccess(Rejected)
            case Some(_)
                if confirmation.exists(proof => !legacy || !browser.acceptsConfirmation(id, proof)) =>
              fuccess(Rejected)
            case Some(_) if completed.getIfPresent(id).isDefined => fuccess(Done)
            // Old returns have no login binding and may already have been applied before rollout.
            case Some(_) if legacy && confirmation.isEmpty => fuccess(ConfirmLegacy(browser.confirmation(id)))
            case Some((sub, method)) => writeDefaults(id, sub, method).map(if _ then Done else Rejected)

  private def writeDefaults(id: StripeSessionId, sub: StripeSubscription, method: String): Fu[Boolean] =
    // A repeated key can return an earlier success after another checkout has changed the customer.
    // Leave that newer choice intact. A repeat can safely return if both defaults already agree.
    client
      .setCustomerPaymentMethod(id, sub.customer, method)
      .flatMap(_ => client.currentPaymentDefaults(sub.customer))
      .flatMap:
        case Some((current, selected)) if current.id == sub.id =>
          if selected != method then fuccess(current.default_payment_method.contains(selected))
          else
            client
              .setSubscriptionPaymentMethod(id, current, method)
              .map: _ =>
                completed.put(id, true)
                true
        case _ => fuccess(false)
