package lila.security

import cats.mtl.Handle.*
import play.api.i18n.Lang
import scalatags.Text.all.*

import lila.common.CryptoHash
import lila.core.config.*
import lila.core.i18n.I18nKey.emails as trans
import lila.mailer.Mailer
import lila.user.{ User, UserRepo, RecoveryProof }

final class Reopen(
    mailer: lila.mailer.Mailer,
    recovery: AccountRecovery,
    userRepo: UserRepo,
    routeUrl: RouteUrl,
    tokenerSecret: Secret,
    transition: StringToken.Transition
)(using Executor, lila.core.i18n.Translator):

  import Mailer.html.*

  def prepare(
      u: UserStr,
      email: EmailAddress,
      closedByMod: User => Fu[Boolean]
  ): Fu[Option[(User, EmailAddress)]] =
    allow:
      eligible(u, email, closedByMod).map(_.some)
    .rescue: code =>
      lila.mon.user.auth.reopenRequest(code).increment()
      fuccess(none)

  private def eligible(
      u: UserStr,
      email: EmailAddress,
      closedByMod: User => Fu[Boolean]
  ): FuRaise[String, (User, EmailAddress)] = for
    existing <- userRepo.byEmail(email.normalize)
    _ <- raiseIf(existing.exists(_.enabled.yes))("emailUsed")
    user <- userRepo.byId(u)
    user <- user.raiseIfNone("noUser")
    _ <- raiseIf(user.enabled.yes)("alreadyActive")
    userEmail <- userRepo.currentOrPrevEmail(user.id)
    userEmail <- userEmail.raiseIfNone("noEmail")
    _ <- raiseIf(!email.similarTo(userEmail))("differentEmail")
    modClosed <- closedByMod(user)
    _ <- raiseIf(modClosed)("nope")
    recoverable <- userRepo.canRecover(user.id)
    _ <- raiseIf(!recoverable)("nope")
  yield user -> userEmail

  def send(user: User, email: EmailAddress)(using lang: Lang): Funit =
    lila.mon.user.auth.reopenRequest("success").increment()
    tokener
      .make(user.id)
      .flatMap: token =>
        userRepo
          .saveReopenLink(user.id, email, CryptoHash.sha256(token))
          .flatMap: saved =>
            saved.so(sendLink(user, email, token))

  private def sendLink(user: User, email: EmailAddress, token: String)(using Lang): Funit =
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

  private def read(token: String): Fu[Option[(User, RecoveryProof)]] =
    AccountRecovery
      .readProof(tokener, token)
      .flatMapz: (payload, proof) =>
        userRepo.reopenLinkUser(payload, proof).map2(_ -> proof)

  def preview(token: String): Fu[Option[User]] = read(token).map2(_._1)

  def confirm(token: String, code: lila.user.TotpToken): Fu[AccountRecovery.Result[User]] =
    read(token).flatMap:
      case None => fuccess(AccountRecovery.Result.Expired)
      case Some((user, proof)) => recovery.reopen(user, Some(code), proof)

  private val tokener = StringToken[UserId](
    tokenerSecret,
    StringToken.Purpose.Reopen,
    transition,
    current = id => userRepo.currentOrPrevEmail(id).dmap(_.so(_.value))
  )
