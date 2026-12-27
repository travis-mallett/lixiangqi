package lila.security

import scalatags.Text.all.*

import lila.common.CryptoHash
import lila.core.config.*
import lila.core.i18n.I18nKey.emails as trans
import lila.core.net.ValidReferrer
import lila.mailer.Mailer
import lila.user.{ User, UserRepo }

final class LoginToken(
    mailer: Mailer,
    recovery: AccountRecovery,
    userRepo: UserRepo,
    routeUrl: RouteUrl,
    tokenerSecret: Secret
)(using Executor, lila.core.i18n.Translator):

  private val tokener = LoginToken.tokener(tokenerSecret)

  def send(user: User, email: EmailAddress)(using referrer: Option[ValidReferrer]): Funit =
    tokener.make(user.id).flatMap { token =>
      userRepo
        .saveLoginLink(user.id, email, CryptoHash.sha256(token))
        .flatMap:
          if _ then sendLink(user, email, token) else funit
    }

  private def sendLink(user: User, email: EmailAddress, token: String)(using
      referrer: Option[ValidReferrer]
  ): Funit =
    lila.mon.email.send.magicLink.increment()
    val url = referrer.foldLeft(routeUrl(routes.Auth.loginWithToken(token))): (url, ref) =>
      ref.propagate(url)
    given play.api.i18n.Lang = user.realLang | lila.core.i18n.defaultLang
    import Mailer.html.*
    mailer.sendOrFail:
      Mailer.Message(
        to = email,
        subject = trans.logInToLichess.txt(user.username),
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

  def preview(token: String): Fu[Option[User]] =
    tokener.read(token).flatMapz(userRepo.loginLinkUser(_, CryptoHash.sha256(token)))

  def confirm(token: String, user: User, code: lila.user.TotpToken): Fu[AccountRecovery.Result[User]] =
    recovery.login(user, CryptoHash.sha256(token), code)

private[security] object LoginToken:
  def tokener(secret: Secret)(using Executor) =
    StringToken[UserId](
      secret = secret,
      getCurrentValue =
        _ => fuccess(StringToken.DateStr.toStr(nowInstant) + "/" + scalalib.SecureRandom.nextString(32)),
      currentValueHashSize = None,
      valueChecker = StringToken.ValueChecker.Custom: (_, stamp) =>
        fuccess(StringToken.DateStr.valueCheck(stamp.takeWhile(_ != '/'), 10.minutes))
    )
