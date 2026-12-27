package lila.security

import scalalib.Iso
import scalatags.Text.all.*

import lila.common.CryptoHash
import lila.core.config.*
import lila.core.i18n.I18nKey.emails as trans
import lila.mailer.Mailer
import lila.user.{ Me, User, UserRepo, RecoveryProof }

final class EmailChange(
    userRepo: UserRepo,
    recovery: AccountRecovery,
    mailer: Mailer,
    routeUrl: RouteUrl,
    tokenerSecret: Secret,
    transition: StringToken.Transition
)(using Executor, lila.core.i18n.Translator):

  import Mailer.html.*

  def send(user: User, email: EmailAddress): Funit =
    email.looksLikeFakeEmail.not.so:
      tokener
        .make(TokenPayload(user.id, email))
        .flatMap: token =>
          userRepo
            .saveChangeLink(user.id, CryptoHash.sha256(token))
            .flatMap: saved =>
              saved.so(sendLink(user, email, token))

  private def sendLink(user: User, email: EmailAddress, token: String): Funit =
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

  private def read(token: String): Fu[Option[(User, EmailAddress, RecoveryProof)]] =
    AccountRecovery
      .readProof(tokener, token)
      .flatMapz: (payload, proof) =>
        userRepo.changeLinkUser(payload.userId, proof).map2((_, payload.email, proof))

  def preview(token: String): Fu[Option[User]] = read(token).map2(_._1)

  def confirm(
      token: String,
      code: lila.user.TotpToken
  ): Fu[AccountRecovery.Result[(Me, Option[EmailAddress], EmailAddress)]] =
    read(token).flatMap:
      case None => fuccess(AccountRecovery.Result.Expired)
      case Some((user, next, proof)) => recovery.changeEmail(user, next, Some(code), proof)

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

  private val tokener = StringToken[TokenPayload](
    tokenerSecret,
    StringToken.Purpose.EmailChange,
    transition,
    current = t => userRepo.email(t.userId).dmap(_.fold("none")(_.value))
  )
