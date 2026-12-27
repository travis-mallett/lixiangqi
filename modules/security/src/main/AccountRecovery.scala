package lila.security

import lila.core.email.NormalizedEmailAddress
import lila.core.net.IpAddress
import lila.core.security.ClearPassword
import lila.memo.RateLimit
import lila.user.{ RecoveryProof, TotpToken, UserRepo }

object AccountRecovery:
  private[security] def readProof[A](tokener: StringToken[A], token: String)(using
      Executor
  ): Fu[Option[(A, RecoveryProof)]] =
    tokener
      .checked(token)
      .map2: checked =>
        val proof = if checked.legacy then RecoveryProof.Legacy
        else RecoveryProof.Issued(lila.common.CryptoHash.sha256(token))
        checked.payload -> proof

  enum Result[+A]:
    case Expired
    case Challenge(invalid: Boolean)
    case Confirmed(value: A)

  final class Requests private[security] (key: String, ipCredits: Int, duration: FiniteDuration)(using
      Executor,
      lila.core.config.RateLimit
  ):
    private val perIP = RateLimit[IpAddress](ipCredits, duration, s"$key.ip")
    private val perEmail = RateLimit[NormalizedEmailAddress](3, duration, s"$key.email", log = false)
    private val perUser = RateLimit[UserId](3, duration, s"$key.user")

    // Only the submitted address and the caller's IP can affect the public response.
    // Lookup, the account's delivery quota and mail transport run independently.
    def apply[A](email: EmailAddress, ip: IpAddress, limited: => Fu[A])(
        accepted: EmailAddress => A
    )(lookup: => Fu[Option[(User, EmailAddress)]])(send: (User, EmailAddress) => Funit): Fu[A] =
      perIP(ip, limited):
        perEmail(email.normalize.eliminateDomainAlias, limited):
          scala.concurrent.Future
            .delegate(lookup)
            .flatMap:
              _.so: (user, stored) =>
                perUser(user.id, funit)(send(user, stored))
            .failed
            .foreach(err => logger.warn(s"$key delivery failed: ${err.getClass.getSimpleName}"))
          fuccess(accepted(email))

final class AccountRecovery(users: UserRepo, totp: TotpVerifier, authenticator: Authenticator)(using
    Executor,
    lila.core.config.RateLimit
):
  import AccountRecovery.Result
  import Result.*

  val links = AccountRecovery.Requests("login.magicLink", 5, 1.hour)
  val resets = AccountRecovery.Requests("password.reset", 20, 1.day)

  private def confirm[A](user: User, code: Option[TotpToken])(run: => Fu[Option[A]]): Fu[Result[A]] =
    if user.totpSecret.isDefined && code.isEmpty then fuccess(Challenge(false))
    else
      totp
        .verifyIfEnabled(user, code.getOrElse(TotpToken("")))
        .flatMap:
          case false => fuccess(Challenge(true))
          case true => run.map(_.fold[Result[A]](Expired)(Confirmed(_)))

  def login(user: User, digest: String, code: TotpToken): Fu[Result[User]] =
    confirm(user, Some(code)) {
      users.consumeLoginLink(user, digest).map(_.option(user))
    }.flatMap:
      case Challenge(true) =>
        users
          .retryLoginLink(user, digest)
          .map:
            if _ then Challenge(true) else Expired
      case other => fuccess(other)

  def reset(user: User, password: ClearPassword, code: TotpToken, proof: RecoveryProof): Fu[Result[User]] =
    confirm(user, Some(code)):
      authenticator.resetPassword(user, password, proof).map(_.option(user))

  def appeal(user: User, code: Option[TotpToken], proof: RecoveryProof): Fu[Result[User]] =
    confirm(user, code):
      users.consumeAppealLink(user, proof).map(_.option(user))

  def reopen(user: User, code: Option[TotpToken], proof: RecoveryProof): Fu[Result[User]] =
    confirm(user, code):
      users
        .reopenWithEmail(user, proof)
        .map: reopened =>
          Option.when(reopened):
            lila.common.Bus.pub(lila.core.security.ReopenAccount(user))
            user

  def changeEmail(
      user: User,
      next: EmailAddress,
      code: Option[TotpToken],
      proof: RecoveryProof
  ): Fu[Result[(Me, Option[EmailAddress], EmailAddress)]] =
    confirm(user, code):
      users
        .email(user.id)
        .flatMap: previous =>
          users
            .confirmEmailChange(user, previous, next, proof)
            .map: changed =>
              Option.when(changed):
                logger.info(s"Changed email for ${user.id}")
                (Me(user), previous, next)
