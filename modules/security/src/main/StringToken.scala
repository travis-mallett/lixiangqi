package lila.security

import scalalib.Iso

import lila.common.CryptoHash
import lila.common.String.base64
import lila.core.config.Secret

/** Expiring, purpose-bound proofs. Only the payload, issue time and random nonce are public. State such as
  * the address or the password snapshot stays on the server.
  */
final class StringToken[A](
    secret: Secret,
    purpose: StringToken.Purpose,
    transition: StringToken.Transition,
    current: A => Fu[String] = (_: A) => fuccess(""),
    clock: () => Instant = () => nowInstant
)(using Executor)(using iso: Iso.StringIso[A]):
  import StringToken.*

  private val root = CryptoHash.Hmac(secret.value)
  private val signer = CryptoHash.Hmac(root.sha256(s"lixiangqi/token/${purpose.domain}/v1"))
  private def tag(message: String): String = signer.sha256(message).take(32)
  private def state(value: String): String = tag(s"state|$value")

  def make(payload: A): Fu[String] =
    current(payload).map: value =>
      val nonce = scalalib.SecureRandom.nextString(nonceLength)
      val body = s"v1|${clock().toMillis}|$nonce|${state(value)}|${iso.to(payload)}"
      base64.encode(s"$body|${tag(body)}")

  def read(token: String): Fu[Option[A]] = checked(token).map2(_.payload)

  private[security] def checked(token: String): Fu[Option[Checked[A]]] =
    if token.length > 2048 then fuccess(None)
    else
      base64
        .decode(token)
        .so: decoded =>
          val at = decoded.lastIndexOf('|')
          if at <= 0 then fuccess(None)
          else
            val body = decoded.take(at)
            val signature = decoded.drop(at + 1)
            val now = clock()
            if signature.length == 32 && CryptoHash.equal(tag(body), signature) then
              body.split("\\|", 5) match
                case Array("v1", date, nonce, hash, payload)
                    if nonce.length == nonceLength && fresh(date, now, now) =>
                  decode(payload).so: value =>
                    current(value).map: snapshot =>
                      Option.when(CryptoHash.equal(state(snapshot), hash))(Checked(value, legacy = false))
                case _ => fuccess(None)
            else if signature.length == 14 then
              transition
                .activeAt(now)
                .flatMapz: activated =>
                  if CryptoHash.equal(root.sha256(body).take(14), signature) then legacy(body, now, activated)
                  else fuccess(None)
            else fuccess(None)

  private def decode(value: String) = scala.util.Try(iso.from(value)).toOption

  private def fresh(stamp: String, now: Instant, latest: Instant) =
    stamp.toLongOption.exists: issued =>
      issued <= latest.toMillis && issued > now.minus(purpose.lifetime).toMillis

  // Read only the precise pre-upgrade format for this purpose. Reset and reopen used the same root.
  private def legacy(body: String, now: Instant, activated: Instant): Fu[Option[Checked[A]]] =
    body.split('|') match
      case Array(payload, value) =>
        decode(payload).so: parsed =>
          val parts = value.split("/", 2)
          val valid = purpose match
            case Purpose.EmailConfirm =>
              current(parsed).map(email => CryptoHash.equal(root.sha256(email).take(10), value))
            case Purpose.PasswordReset | Purpose.EmailChange =>
              if parts.length == 2 && fresh(parts.head, now, activated) then
                current(parsed).map(CryptoHash.equal(_, parts.last))
              else fuccess(false)
            case Purpose.Login =>
              fuccess(parts.length == 2 && parts.last.length == 32 && fresh(parts.head, now, activated))
            case Purpose.Reopen | Purpose.Turnstile => fuccess(fresh(value, now, activated))
          valid.map(ok => Option.when(ok)(Checked(parsed, legacy = true)))
      case _ => fuccess(None)

object StringToken:
  private val nonceLength = 32

  enum Purpose(val domain: String, val lifetime: FiniteDuration):
    case PasswordReset extends Purpose("password-reset", 10.minutes)
    case Reopen extends Purpose("account-reopen", 20.minutes)
    case EmailConfirm extends Purpose("email-confirm", 24.hours)
    case EmailChange extends Purpose("email-change", 10.minutes)
    case Login extends Purpose("login-token", 10.minutes)
    case Turnstile extends Purpose("turnstile", 10.minutes)

  private[security] case class Checked[A](payload: A, legacy: Boolean)

  final class Transition private[security] (started: Fu[Option[Instant]]):
    private[security] def activeAt(now: Instant)(using Executor): Fu[Option[Instant]] =
      started.map(_.filter(at => !now.isBefore(at) && now.isBefore(at.plus(20.minutes))))

  object Transition:
    val closed = new Transition(fuccess(None))

    // One durable boundary for all instances. A restart must not revive old links, especially
    // untimestamped signup confirmations. New tokens never need the database marker.
    def start(coll: lila.db.dsl.Coll)(using Executor): Transition =
      import lila.db.dsl.{ *, given }
      new Transition(
        coll
          .findAndUpdateSimplified[Bdoc](
            $id("account-links-v1"),
            $doc("$setOnInsert" -> $doc("activatedAt" -> nowInstant)),
            fetchNewObject = true,
            upsert = true
          )
          .map(_.flatMap(_.getAsOpt[Instant]("activatedAt")))
          .recover:
            case scala.util.control.NonFatal(_) =>
              logger.warn("Cannot read account link transition, accepting only current links")
              None
      )
