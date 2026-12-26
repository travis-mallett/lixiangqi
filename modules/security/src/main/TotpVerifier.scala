package lila.security

import java.nio.charset.StandardCharsets.US_ASCII
import java.security.MessageDigest
import java.util.{ HexFormat, Locale }
import org.apache.commons.codec.binary.Base32
import scalalib.SecureRandom

import lila.core.user.TotpSecret
import lila.db.dsl.{ *, given }
import lila.user.{ BSONFields as F, TotpToken, UserRepo }
import lila.user.TotpSecret.{ base32, matchingPeriod, random }

final class TotpVerifier(
    users: UserRepo,
    cache: lila.memo.CacheApi,
    notifyDisabled: User => Unit
)(using Executor):
  private val enrollment = cache.notLoadingSync[(UserId, String), TotpSecret](256, "totp.enrollment"):
    _.maximumSize(4096).expireAfterWrite(10.minutes).build()

  def issue(id: UserId, binding: String): String =
    val secret = random
    enrollment.put(id -> binding, secret)
    secret.base32

  def pending(id: UserId, binding: String): Option[String] =
    enrollment.getIfPresent(id -> binding).map(_.base32)

  def setup(id: UserId, binding: String, data: SecurityForm.TwoFactor): Fu[Option[List[String]]] =
    val key = id -> binding
    enrollment
      .getIfPresent(key)
      .filter(_.base32 == data.secret)
      .so: secret =>
        limited(id, $doc(F.totpSecret.$exists(false))):
          secret
            .matchingPeriod(data.token)
            .filter(_ => enrollment.underlying.asMap().remove(key, secret))
            .so: step =>
              val codes = generate()
              users.setupTwoFactor(id, secret, step, codes.map(digest)).map(_.option(codes))

  def verify(user: User, token: TotpToken): Fu[Boolean] =
    user.totpSecret.so: secret =>
      val factor = $doc(F.totpSecret -> secret.secret)
      limited(user.id, factor) {
        val selector = $id(user.id) ++ factor
        val checked = if token.value.length == 6 then
          secret
            .matchingPeriod(token)
            .so: step =>
              users.coll.update
                .one(
                  selector ++ $or(F.totpLastPeriod.$exists(false), F.totpLastPeriod.$lt(step)),
                  $set(F.totpLastPeriod -> step)
                )
                .map(_.nModified == 1)
        else if token.value.length <= 32 then
          val hash = digest(token.value)
          users.coll.update
            .one(
              selector ++ $doc(F.totpRecoveryCodes -> hash),
              $pull(F.totpRecoveryCodes -> hash)
            )
            .map(_.nModified == 1)
        else fuccess(false)
        checked.map(verified => Option.when(verified)(()))
      }.map(_.isDefined)

  def verifyIfEnabled(user: User, token: TotpToken): Fu[Boolean] =
    if user.totpSecret.isDefined then verify(user, token) else fuccess(true)

  def regenerate(user: User, token: TotpToken): Fu[Option[List[String]]] =
    user.totpSecret.so: secret =>
      verify(user, token).flatMap: valid =>
        valid.so:
          val codes = generate()
          users.coll.update
            .one(
              $id(user.id) ++ $doc(F.totpSecret -> secret.secret),
              $set(F.totpRecoveryCodes -> codes.map(digest))
            )
            .map(result => Option.when(result.nModified == 1)(codes))

  def disable(user: User, token: TotpToken): Fu[Boolean] =
    verify(user, token).flatMap: valid =>
      valid.so:
        users
          .disableTwoFactor(user.id, user.totpSecret)
          .map: result =>
            if result.nModified == 1 then
              notifyDisabled(user)
              true
            else false

  // Reserve before checking so parallel requests on different servers share the same five slots.
  // Refund only this attempt on success. At most five timestamps and random IDs are retained.
  private def limited[A](id: UserId, factor: Bdoc)(check: => Fu[Option[A]]): Fu[Option[A]] =
    val now = nowInstant
    val nonce = SecureRandom.nextString(20)
    val oldest = s"${F.totpAttempts}.4.at"
    val claim = $doc("at" -> now, "nonce" -> nonce)
    users.coll.update
      .one(
        $id(id) ++ factor ++ $or(oldest.$exists(false), oldest.$lte(now.minusSeconds(900))),
        $push(F.totpAttempts -> $doc("$each" -> List(claim), "$sort" -> $doc("at" -> -1), "$slice" -> 5))
      )
      .flatMap: result =>
        (result.nModified == 1).so:
          check.flatMap:
            case None => fuccess(None)
            case success =>
              users.coll.update
                .one(
                  $id(id),
                  $pull(F.totpAttempts -> $doc("nonce" -> nonce))
                )
                .inject(success)

  private def generate(): List[String] =
    val encoder = new Base32()
    List.fill(10)(encoder.encodeAsString(SecureRandom.nextBytes(10)).grouped(4).mkString("-"))

  private def digest(code: String): String =
    val normalized = code.replace("-", "").replace(" ", "").toUpperCase(Locale.ROOT)
    HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(normalized.getBytes(US_ASCII)))
