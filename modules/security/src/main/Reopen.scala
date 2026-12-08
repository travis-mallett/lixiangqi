package lila.security

import play.api.i18n.Lang
import scalatags.Text.all.*

import lila.core.config.*
import lila.core.i18n.I18nKey.{ emails as trans, validation }
import lila.mailer.Mailer
import lila.user.{ User, UserRepo }

final class Reopen(
    mailer: lila.mailer.Mailer,
    userRepo: UserRepo,
    routeUrl: RouteUrl,
    tokenerSecret: Secret
)(using Executor, lila.core.i18n.Translator):

  import Mailer.html.*

  def prepare(
      u: UserStr,
      email: EmailAddress,
      closedByMod: User => Fu[Boolean]
  )(using Lang): FuRaise[(String, String), User] = for
    existing <- userRepo.byEmail(email.normalize)
    _ <- raiseIf(existing.exists(_.enabled.yes)):
      "emailUsed" -> validation.reopenEmailAlreadyInUse.txt()
    user <- userRepo.byId(u)
    user <- user.raiseIfNone("noUser" -> validation.reopenNoAccount.txt())
    _ <- raiseIf(user.enabled.yes):
      "alreadyActive" -> validation.reopenAlreadyActive.txt()
    userEmail <- userRepo.currentOrPrevEmail(user.id)
    userEmail <- userEmail.raiseIfNone:
      "noEmail" -> validation.reopenNoEmail.txt()
    _ <- raiseIf(!email.similarTo(userEmail)):
      "differentEmail" -> validation.reopenDifferentEmail.txt()
    modClosed <- closedByMod(user)
    _ <- raiseIf(modClosed):
      "nope" -> validation.reopenClosedByModerator.txt()
    flags <- userRepo.closedFlags(user)
    _ <- raiseIf(flags.exists(_.forever)):
      "nope" -> validation.reopenClosedForever.txt()
  yield user

  def send(user: User, email: EmailAddress)(using lang: Lang): Funit =
    tokener.make(user.id).flatMap { token =>
      lila.mon.email.send.reopen.increment()
      val url = routeUrl(routes.Account.reopenLogin(token))
      mailer.sendOrFail:
        Mailer.Message(
          to = email,
          subject = trans.reopen_subject.txt(user.username),
          text = Mailer.txt.addServiceNote(s"""
${trans.passwordReset_clickOrIgnore.txt()}

$url

${trans.common_orPaste.txt()}"""),
          htmlBody = emailMessage(
            p(trans.passwordReset_clickOrIgnore()),
            potentialAction(metaName(trans.logIn_action.txt()), Mailer.html.url(url)),
            serviceNote
          ).some
        )
    }

  def confirm(token: String): Fu[Option[User]] =
    tokener.read(token).flatMapz(userRepo.disabledById).flatMapz { user =>
      for
        flags <- userRepo.closedFlags(user)
        canReopen = flags.exists(_.forever).not
        _ <- canReopen.so(userRepo.reopen(user.id))
        reopened = canReopen.option(user)
      yield
        if reopened.isDefined
        then lila.common.Bus.pub(lila.core.security.ReopenAccount(user))
        reopened
    }

  private val tokener = StringToken.withLifetime[UserId](tokenerSecret, 20.minutes)
