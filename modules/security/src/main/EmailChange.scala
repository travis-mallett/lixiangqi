package lila.security

import scalalib.Iso
import scalatags.Text.all.*

import lila.core.config.*
import lila.core.i18n.I18nKey.emails as trans
import lila.mailer.Mailer
import lila.user.{ Me, User, UserRepo }

final class EmailChange(
    userRepo: UserRepo,
    recovery: AccountRecovery,
    mailer: Mailer,
    routeUrl: RouteUrl,
    tokenerSecret: Secret
)(using Executor, lila.core.i18n.Translator):

  import Mailer.html.*

  def send(user: User, email: EmailAddress): Funit =
    email.looksLikeFakeEmail.not.so:
      tokener.make(TokenPayload(user.id, email)).flatMap { token =>
        lila.mon.email.send.change.increment()
        given play.api.i18n.Lang = user.realLang | lila.core.i18n.defaultLang
        val url = routeUrl(routes.Account.emailConfirm(token))
        loggerAuth.info(s"Email change requested for ${user.id}")
        mailer.sendOrFail:
          Mailer.Message(
            to = email,
            subject = trans.emailChange_subject.txt(user.username),
            text = Mailer.txt.addServiceNote(s"""
${trans.emailChange_intro.txt()}
${trans.emailChange_click.txt()}

$url

${trans.common_orPaste.txt()}
"""),
            htmlBody = emailMessage(
              pDesc(trans.emailChange_intro()),
              p(trans.emailChange_click()),
              potentialAction(metaName(trans.emailChange_action.txt()), Mailer.html.url(url)),
              serviceNote
            ).some
          )
      }

  private def read(token: String): Fu[Option[(User, EmailAddress)]] =
    tokener
      .read(token)
      .flatMapz: payload =>
        userRepo.enabledById(payload.userId).map(_.map(_ -> payload.email))

  def preview(token: String): Fu[Option[User]] = read(token).map(_.map(_._1))

  def confirm(
      token: String,
      code: lila.user.TotpToken
  ): Fu[AccountRecovery.Result[(Me, Option[EmailAddress], EmailAddress)]] =
    read(token).flatMap:
      case None => fuccess(AccountRecovery.Result.Expired)
      case Some((user, next)) => recovery.changeEmail(user, next, Some(code))

  case class TokenPayload(userId: UserId, email: EmailAddress)

  private given Iso.StringIso[TokenPayload] with
    private val sep = ' '
    val from = str =>
      str
        .split(sep)
        .match
          case Array(id, email) => EmailAddress.from(email).map { TokenPayload(UserId(id), _) }
          case _ => none
        .err("Invalid token payload")
    val to = a => s"${a.userId}$sep${a.email}"

  private val tokener = StringToken.withLifetimeAndFutureValue[TokenPayload](
    secret = tokenerSecret,
    lifetime = 10.minutes,
    getCurrentValue = t => userRepo.email(t.userId).dmap(_.fold("none")(_.value))
  )
