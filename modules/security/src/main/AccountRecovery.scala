package lila.security

import lila.core.security.ClearPassword
import lila.user.{ TotpToken, UserRepo }

object AccountRecovery:
  enum Result[+A]:
    case Expired
    case Challenge(invalid: Boolean)
    case Confirmed(value: A)

final class AccountRecovery(users: UserRepo, totp: TotpVerifier, authenticator: Authenticator)(using
    Executor
):
  import AccountRecovery.Result
  import Result.*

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

  def reset(user: User, password: ClearPassword, code: TotpToken): Fu[Result[User]] =
    confirm(user, Some(code)):
      authenticator.resetPassword(user, password).map(_.option(user))

  def appeal(user: User, code: Option[TotpToken]): Fu[Result[User]] =
    confirm(user, code)(fuccess(Some(user)))

  def reopen(user: User, code: Option[TotpToken]): Fu[Result[User]] =
    confirm(user, code):
      users
        .reopenWithEmail(user)
        .map: reopened =>
          Option.when(reopened):
            lila.common.Bus.pub(lila.core.security.ReopenAccount(user))
            user

  def changeEmail(
      user: User,
      next: EmailAddress,
      code: Option[TotpToken]
  ): Fu[Result[(Me, Option[EmailAddress], EmailAddress)]] =
    confirm(user, code):
      users
        .email(user.id)
        .flatMap: previous =>
          users
            .confirmEmailChange(user, previous, next)
            .map: changed =>
              Option.when(changed):
                logger.info(s"Changed email for ${user.id}")
                (Me(user), previous, next)
