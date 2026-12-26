package lila.security

import scalatags.Text.all.*
import com.roundeights.hasher.Implicits.*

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
)(using Executor, lila.core.i18n.Translator, lila.core.config.RateLimit):

  private val tokener = LoginToken.tokener(tokenerSecret)

  def send(user: User, email: EmailAddress)(using referrer: Option[ValidReferrer]): Funit =
    tokener.make(user.id).flatMap { token =>
      userRepo
        .saveLoginLink(user.id, email, token.sha256.hex)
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
    tokener.read(token).flatMapz(userRepo.loginLinkUser(_, token.sha256.hex))

  def confirm(token: String, user: User, code: lila.user.TotpToken): Fu[AccountRecovery.Result[User]] =
    recovery.login(user, token.sha256.hex, code)

  object rateLimit:

    import play.api.mvc.RequestHeader
    import lila.memo.RateLimit
    import lila.common.HTTPRequest
    import lila.core.net.IpAddress

    private lazy val rateLimitPerIP = RateLimit[IpAddress](
      credits = 5,
      duration = 1.hour,
      key = "login.magicLink.ip"
    )

    private lazy val rateLimitPerUser = RateLimit[UserId](
      credits = 3,
      duration = 1.hour,
      key = "login.magicLink.user"
    )

    private lazy val rateLimitPerEmail = RateLimit[String](
      credits = 3,
      duration = 1.hour,
      key = "login.magicLink.email"
    )

    def apply[A](user: User, email: EmailAddress, req: RequestHeader, default: => Fu[A])(
        run: => Fu[A]
    ): Fu[A] =
      rateLimitPerUser(user.id, default):
        rateLimitPerEmail(email.value, default):
          rateLimitPerIP(HTTPRequest.ipAddress(req), default):
            run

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
