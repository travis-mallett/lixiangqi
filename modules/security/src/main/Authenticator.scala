package lila.security

import play.api.data.{ Form, FormError }

import lila.common.CryptoHash
import lila.core.email.{ UserStrOrEmail, NormalizedEmailAddress }
import lila.core.security.{ ClearPassword, HashedPassword }
import lila.db.dsl.{ *, given }
import lila.user.{ AuthData, BSONFields as F, RecoveryProof, TotpToken, UserRepo }

case class LoginForm(username: UserStrOrEmail, password: ClearPassword, token: Option[String])
case class PasswordAndToken(password: ClearPassword, token: Option[TotpToken])
type CredentialCheck = ClearPassword => Boolean
case class LoginCandidate(user: User, check: CredentialCheck, isBlanked: Boolean, must2fa: Boolean = false):
  import LoginCandidate.*
  def authenticate(p: PasswordAndToken, verifier: TotpVerifier)(using Executor): Fu[Result] =
    val result: Fu[Result] =
      if !check(p.password) || isBlanked then fuccess(Result.InvalidUsernameOrPassword)
      else if user.totpSecret.isEmpty && must2fa then fuccess(Result.Must2fa)
      else if user.totpSecret.isEmpty then fuccess(Result.Success(user))
      else
        p.token match
          case None => fuccess(Result.MissingTotpToken)
          case Some(token) =>
            verifier
              .verify(user, token)
              .map:
                if _ then Result.Success(user) else Result.InvalidTotpToken
    result.addEffect(res => lila.mon.user.auth.count(res.success).increment())

object LoginCandidate:
  enum Result(val toOption: Option[User]):
    def success = toOption.isDefined
    case Success(user: User) extends Result(user.some)
    case InvalidUsernameOrPassword extends Result(none)
    case Must2fa extends Result(none)
    case WeakPassword extends Result(none)
    case MissingTotpToken extends Result(none)
    case InvalidTotpToken extends Result(none)

  def totpError(form: Form[?]) = form.errors match
    case List(FormError("", Seq(err), _)) =>
      (err == "MissingTotpToken" || err == "InvalidTotpToken").option(err)
    case _ => none

final class Authenticator(
    passHasher: PasswordHasher,
    userRepo: UserRepo
)(using Executor)
    extends lila.core.security.Authenticator:

  def passEnc(p: ClearPassword): HashedPassword = passHasher.hash(p)

  private val dummyHash = passEnc(ClearPassword(scalalib.SecureRandom.nextString(32)))

  private def reject(password: ClearPassword): Boolean =
    val _ = passHasher.check(dummyHash, password)
    false

  private[security] def authenticateLogin(
      candidate: Option[LoginCandidate],
      credentials: PasswordAndToken,
      verifier: TotpVerifier
  ): Fu[LoginCandidate.Result] =
    candidate match
      case Some(found) => found.authenticate(credentials, verifier)
      case None =>
        val _ = reject(credentials.password)
        fuccess(LoginCandidate.Result.InvalidUsernameOrPassword)

  def compare(auth: AuthData, p: ClearPassword): Boolean =
    if auth.bpass.isBlank then reject(p)
    else
      val newP = auth.salt.fold(p): s =>
        val salted = s"${p.value}{$s}" // BC
        ClearPassword(if ~auth.sha512 then CryptoHash.sha512(salted) else CryptoHash.sha1(salted))
      passHasher.check(auth.bpass, newP)

  def loginCandidate(using me: Me): Fu[LoginCandidate] =
    loginCandidateById(me.userId).dmap { _ | LoginCandidate(me, reject, false) }

  def loginCandidateById(id: UserId): Fu[Option[LoginCandidate]] =
    loginCandidate($id(id))

  def loginCandidateByEmail(email: NormalizedEmailAddress): Fu[Option[LoginCandidate]] =
    loginCandidate($doc(F.email -> email))

  def setPassword(id: UserId, p: ClearPassword): Funit = updatePassword($id(id), p).void

  def resetPassword(user: User, p: ClearPassword, proof: RecoveryProof): Fu[Boolean] =
    updatePassword(userRepo.resetLinkSelector(user, proof), p)

  private def updatePassword(selector: Bdoc, p: ClearPassword): Fu[Boolean] =
    userRepo.coll.update
      .one(
        selector,
        $set(F.bpass -> passEnc(p).bytes, F.resetLink -> RecoveryProof.retired) ++ $unset(
          F.salt,
          F.sha512,
          F.loginLink,
          F.loginLinkFailures
        )
      )
      .map(_.nModified == 1)

  private def authWithBenefits(auth: AuthData)(p: ClearPassword): Boolean =
    val res = compare(auth, p)
    if res && auth.salt.isDefined then
      for _ <- setPassword(id = auth._id, p)
      yield lila.mon.user.auth.bcFullMigrate.increment()
    res

  private def loginCandidate(select: Bdoc): Fu[Option[LoginCandidate]] = {
    import lila.user.BSONHandlers.given
    userRepo.coll
      .one[AuthData](select, AuthData.projection)
      .zip(userRepo.coll.one[User](select))
      .map:
        case (Some(authData), Some(user)) =>
          LoginCandidate(user, authWithBenefits(authData), isBlanked = authData.bpass.isBlank).some
        case _ => none
  }.recover:
    case _: reactivemongo.api.bson.exceptions.HandlerException => none
    case _: reactivemongo.api.bson.exceptions.BSONValueNotFoundException => none // erased user
