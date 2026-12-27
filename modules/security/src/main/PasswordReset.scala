package lila.security

import play.api.i18n.Lang
import scalatags.Text.all.*

import lila.common.CryptoHash
import lila.core.config.*
import lila.core.i18n.I18nKey.emails as trans
import lila.mailer.Mailer
import lila.user.{ User, UserRepo, RecoveryProof }

object PasswordReset:

  enum Origin:
    case Lichess, Takex3

final class PasswordReset(
    mailer: Mailer,
    userRepo: UserRepo,
    routeUrl: RouteUrl,
    tokenerSecret: Secret,
    transition: StringToken.Transition
)(using Executor, lila.core.i18n.Translator):

  import Mailer.html.*
  import PasswordReset.Origin

  def send(user: User, email: EmailAddress, origin: Origin = Origin.Lichess)(using lang: Lang): Funit =
    tokener
      .make(user.id)
      .flatMap: token =>
        userRepo
          .saveResetLink(user.id, email, CryptoHash.sha256(token))
          .flatMap: saved =>
            saved.so(sendLink(user, email, origin, token))

  private def sendLink(user: User, email: EmailAddress, origin: Origin, token: String)(using Lang): Funit =
    lila.mon.email.send.resetPassword.increment()
    val confirmRoute = origin match
      case Origin.Takex3 => routes.Auth.passwordResetConfirmTakex3(token)
      case Origin.Lichess => routes.Auth.passwordResetConfirm(token)
    val url = routeUrl(confirmRoute)
    mailer.sendOrFail:
      Mailer.Message(
        to = email,
        subject = trans.passwordReset_subject.txt(user.username),
        text = Mailer.txt.addServiceNote(s"""
${trans.passwordReset_intro.txt()}

${trans.passwordReset_clickOrIgnore.txt()}

$url

${trans.common_orPaste.txt()}"""),
        htmlBody = emailMessage(
          pDesc(trans.passwordReset_intro()),
          p(trans.passwordReset_clickOrIgnore()),
          potentialAction(metaName(trans.passwordReset_action.txt()), Mailer.html.url(url)),
          serviceNote
        ).some
      )

  def preview(token: String): Fu[Option[(User, RecoveryProof)]] =
    AccountRecovery
      .readProof(tokener, token)
      .flatMapz: (payload, proof) =>
        userRepo.resetLinkUser(payload, proof).map2(_ -> proof)
      .recover:
        case _: reactivemongo.api.bson.exceptions.BSONValueNotFoundException => none

  private val tokener = StringToken[UserId](
    tokenerSecret,
    StringToken.Purpose.PasswordReset,
    transition,
    current = id =>
      for
        hash <- userRepo.getPasswordHash(id)
        email <- userRepo.email(id)
      yield ~hash + email.so(_.value)
  )
