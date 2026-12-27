package controllers
import play.api.data.Form
import play.api.libs.json.*
import play.api.mvc.*

import lila.app.{ *, given }
import lila.core.i18n.I18nKey
import lila.common.HTTPRequest
import lila.common.Json.given
import lila.core.id.SessionId
import lila.core.email.{ UserIdOrEmail, UserStrOrEmail }
import lila.core.net.ValidReferrer
import lila.core.security.{ ClearPassword, TurnstilePublicConfig }
import lila.core.misc.AuthCustomUi
import lila.memo.RateLimit
import lila.security.AccountRecovery.Result as Recovery
import lila.user.TotpToken
import lila.web.ui.AccountConfirmation
import lila.security.SecurityForm.{ MagicLink, PasswordReset }
import lila.security.{ FingerPrint, Signup, EmailConfirm, IsPwned, PasswordReset as PasswordResetService }

final class Auth(env: Env, accountC: => Account) extends LilaController(env):

  import env.security.{ api, forms }
  def logger = lila.security.loggerAuth

  private given (using Context): Option[ValidReferrer] = env.web.referrerRedirect.fromReq

  private def referrerOr(default: => Call)(using referrer: Option[ValidReferrer]): String =
    referrer.fold(default.url)(_.value)

  def authenticateUser(
      u: UserModel,
      pwned: IsPwned,
      remember: Boolean,
      result: => Option[Result] = None
  )(using ctx: Context): Fu[Result] = {
    for
      sessionId <- api.saveAuthentication(u.id, ctx.mobileApiVersion, pwned)
      res <- negotiate(
        result | Redirect(referrerOr(routes.Lobby.home)),
        for
          povs <- env.round.proxyRepo.urgentGames(u)
          perfs <- ctx.pref.showRatings.optionFu(env.user.perfsRepo.perfsOf(u))
          _ <- env.msg.systemMsg.lichobileDeprecationMessage(u)
        yield Ok:
          env.user.jsonView.full(u, perfs, withProfile = true, viewer = Some(u.id)) ++ Json.obj(
            "nowPlaying" -> JsArray(povs.value.take(20).map(env.api.lobbyApi.nowPlaying))
          )
      ).map(authenticateCookie(sessionId, remember))
    yield res
  }.recoverWith(authRecovery)

  private def authenticateAppealUser(
      u: UserModel,
      redirect: String => Result,
      url: Call = routes.Appeal.landing
  )(using
      ctx: Context
  ): Fu[Result] =
    api.appeal
      .saveAuthentication(u.id)
      .flatMap: sessionId =>
        authenticateCookie(sessionId, remember = false):
          redirect(url.url)
      .recoverWith(authRecovery)

  private def authenticateCookie(sessionId: SessionId, remember: Boolean)(
      result: Result
  )(using RequestHeader) =
    result.withCookies(
      env.security.lilaCookie.withSession(remember = remember) { s =>
        EmailConfirm.cookie.clear(s + (api.sessionIdKey -> sessionId.value))
      }
    )

  private def authRecovery(using ctx: Context): PartialFunction[Throwable, Fu[Result]] =
    case lila.security.SecurityApi.MustConfirmEmail(_) =>
      if HTTPRequest.isXhr(ctx.req)
      then Ok(s"ok:${routes.Auth.checkYourEmail}")
      else BadRequest.async(accountC.renderCheckYourEmail)

  def login = Open:
    renderLogin(AuthVariant.Lichess, routes.Auth.login)

  def loginTakex3 = Open:
    withTakex3Referrer(routes.Auth.login):
      renderLogin(AuthVariant.Takex3, routes.Auth.loginTakex3)

  def loginLang = LangPage(routes.Auth.login)(serveLogin)

  private enum AuthVariant:
    case Lichess, Takex3

  private def takex3Client = env.oAuth.signedClients.takex3

  private def signedClient(using ref: Option[ValidReferrer]) =
    ref.flatMap(env.oAuth.signedClients.signedReferrerClient)

  private def withTakex3Referrer(fallback: Call, requireSimpleSignup: Boolean = false)(run: => Fu[Result])(
      using Option[ValidReferrer]
  ) =
    val allowed =
      if requireSimpleSignup then simpleSignup.exists(_.client == takex3Client)
      else signedClient.contains(takex3Client)
    if allowed then run else Redirect(fallback).toFuccess

  private def authCustomUi(variant: AuthVariant)(using
      Option[ValidReferrer]
  ): Option[AuthCustomUi] =
    variant match
      case AuthVariant.Takex3 => takex3Client.design
      case AuthVariant.Lichess => signedClient.flatMap(_.design)

  private def serveLogin(using ctx: Context, referrer: Option[ValidReferrer]): Fu[Result] =
    renderLogin(AuthVariant.Lichess, routes.Auth.login)

  private def renderLogin(
      variant: AuthVariant,
      canonical: Call
  )(using ctx: Context, referrer: Option[ValidReferrer]) = NoBot:
    val switch = get("switch").orElse(get("as"))
    t3Counter(_.login.load)
    referrer.ifTrue(ctx.isAuth).ifTrue(switch.isEmpty) match
      case Some(url) =>
        t3Counter(_.login.success)
        Redirect(url.value) // redirect immediately if already logged in
      case None =>
        val prefillUsername = UserStrOrEmail(~switch.filter(_ != "1"))
        val form = api.loginFormFilled(prefillUsername)
        val password = variant == AuthVariant.Takex3 || authCustomUi(variant).isDefined ||
          get("method").contains("password") || switch.isDefined
        Ok.page(if password then loginPage(variant, form) else views.auth.entry)
          .map(_.withCanonical(canonical))

  def authenticate = OpenBody:
    serveAuthenticate(AuthVariant.Lichess)

  def authenticateTakex3 = OpenBody:
    withTakex3Referrer(routes.Auth.login):
      serveAuthenticate(AuthVariant.Takex3)

  private def serveAuthenticate(variant: AuthVariant)(using BodyContext[?]) =
    NoCrawlers:
      Firewall:
        WebLogin(ctx.req):
          def redirectTo(url: String) = if HTTPRequest.isXhr(ctx.req) then Ok(s"ok:$url") else Redirect(url)
          val isRemember = api.rememberForm.bindFromRequest().value | true
          bindForm(api.loginForm)(
            err =>
              negotiate(
                Unauthorized.page(loginPage(variant, err, isRemember)),
                Unauthorized(doubleJsonFormErrorBody(err))
              ),
            loginData =>
              val turnstileResult =
                env.security.turnstileCookie.test(loginData) >>| env.security.turnstile.verify()
              turnstileResult.flatMap:
                if _ then
                  LoginRateLimit(loginData.username.normalize, ctx.req): chargeLimiters =>
                    env.security.pwned
                      .isPwned(loginData.password)
                      .flatMap: pwned =>
                        if pwned.yes then chargeLimiters()
                        val isEmail = EmailAddress.isValid(loginData.username.value)
                        api.authenticateLogin(loginData, pwned).flatMap {
                          _.fold(
                            err =>
                              chargeLimiters()
                              lila.mon.security.login
                                .attempt(isEmail, pwned = pwned.yes, result = false)
                                .increment()
                              negotiate(
                                lila.security.LoginCandidate.totpError(err) match
                                  case None =>
                                    t3Counter(_.login.failure("credentials"))
                                    Unauthorized.page(loginPage(variant, err, isRemember))
                                  case Some(err) =>
                                    for cookie <- env.security.turnstileCookie.create(loginData)
                                    yield Ok(err).withCookies(cookie),
                                Unauthorized(doubleJsonFormErrorBody(err))
                              )
                            ,
                            u =>
                              if u.enabled.no then
                                t3Counter(_.login.failure("closed"))
                                negotiate(
                                  env.mod.logApi.closedByTeacher(u).flatMap {
                                    if _ then
                                      authenticateAppealUser(u, redirectTo, routes.Appeal.closedByTeacher)
                                    else
                                      env.mod.logApi.closedByMod(u).flatMap {
                                        if _ then authenticateAppealUser(u, redirectTo)
                                        else redirectTo(routes.Account.reopen.url)
                                      }
                                  },
                                  Unauthorized(jsonError("This account is closed."))
                                )
                              else
                                lila.mon.security.login
                                  .attempt(isEmail, pwned = pwned.yes, result = true)
                                  .increment()
                                t3Counter(_.login.success)
                                env.user.repo.email(u.id).foreach(_.foreach(garbageCollect(u)))
                                val ref = referrerOr(routes.Lobby.home)
                                authenticateUser(u, pwned, isRemember, redirectTo(ref).some)
                          )
                        }
                else
                  t3Counter(_.login.failure("turnstile"))
                  BadRequest.page:
                    loginPage(
                      variant,
                      api.loginForm.fill(loginData).withGlobalError("Session timed out, please try again"),
                      isRemember
                    )
          )

  private def loginPage(variant: AuthVariant, form: Form[?], isRemember: Boolean = true)(using
      Context,
      TurnstilePublicConfig
  ) =
    given Option[AuthCustomUi] = authCustomUi(variant)
    variant match
      case AuthVariant.Takex3 => views.authTakex3.login(form, isRemember)
      case AuthVariant.Lichess => views.auth.login(form, isRemember)

  private def t3Counter(counter: lila.mon.signedClient.type => String => kamon.metric.Counter)(using
      Option[ValidReferrer]
  ) = simpleSignup.foreach: ss =>
    counter(lila.mon.signedClient)(ss.client.clientId.value).increment()

  private val clasLoginRateLimit = lila.clas.ClasLoginLimit(using env.net.rateLimit)

  def clasLogin = OpenBody:
    Firewall:
      clasLoginRateLimit(HTTPRequest.ipAddress(ctx.req), rateLimited): charge =>
        def failed =
          charge()
          Redirect(routes.Clas.index)
            .flashFailure(I18nKey.web.flashAuthInvalidOrExpiredLoginCode.txt()(using ctx.translate))
        bindForm(lila.clas.ClasForm.login)(
          _ => failed,
          code =>
            env.clas.login
              .login(code)
              .flatMap:
                case None => failed.toFuccess
                case Some((user, clsId)) =>
                  val redir = Redirect(routes.Clas.show(clsId)).flashSuccess:
                    lila.core.i18n.I18nKey.emails.welcome_subject.txt(user.username)
                  authenticateUser(user, IsPwned.No, false, redir.some)
        )

  def logout = Open:
    val sid = env.security.api.reqSessionId(ctx.req)
    for
      _ <- sid.so(env.security.store.delete)
      _ <- sid.so(env.push.browserSub.unsubscribeBySession)
      res <- negotiate(Redirect(routes.Auth.login), jsonOkResult)
    yield res.withCookies(env.security.lilaCookie.newSession)

  def logoutGet = Auth { _ ?=> _ ?=>
    Ok.page(views.auth.logout)
  }

  def signup = Open:
    serveSignup(AuthVariant.Lichess, routes.Auth.signup)

  def signupTakex3 = Open:
    withTakex3Referrer(routes.Auth.signup, requireSimpleSignup = true):
      serveSignup(AuthVariant.Takex3, routes.Auth.signupTakex3)

  def signupLang = LangPage(routes.Auth.signup)(serveSignup)

  private def serveSignup(using Context, Option[ValidReferrer]): Fu[Result] =
    serveSignup(AuthVariant.Lichess, routes.Auth.signup)

  private def serveSignup(
      variant: AuthVariant,
      canonical: Call
  )(using Context, Option[ValidReferrer]) = NoTor:
    if simpleSignup.isEmpty && externalSignup.isEmpty && !get("method").contains("email") then
      redirectWithReferrer(routes.Auth.login).toFuccess
    else
      t3Counter(_.signup.load)
      val form = forms.signup.full(simpleSignup, external = externalSignup.isDefined)
      Ok.page(signupPage(variant, form.form, form.simple)).map(_.withCanonical(canonical))

  private def simpleSignup(using ref: Option[ValidReferrer]) =
    ref.flatMap(env.oAuth.signedClients.simpleSignupFrom)

  private def externalSignup(using ctx: Context, ref: Option[ValidReferrer]) =
    if ctx.isAuth || simpleSignup.isDefined then None else env.security.externalLogin.signupIdentity

  private def clearExternalSignup()(using ctx: Context): Unit =
    ctx.req.cookies
      .get(lila.security.ExternalLogin.cookie.name)
      .foreach(c => env.security.externalLogin.clear(c.value))

  private def authLog(user: UserName, email: Option[EmailAddress], msg: String)(using ctx: Context) =
    for proxy <- env.security.ip2proxy.ofReq(ctx.req)
    do logger.info(s"$proxy $user ${email.fold("-")(_.value)} $msg")

  def signupPost = OpenBody:
    serveSignupPost(AuthVariant.Lichess)

  def signupPostTakex3 = OpenBody:
    withTakex3Referrer(routes.Auth.signup, requireSimpleSignup = true):
      serveSignupPost(AuthVariant.Takex3)

  private def serveSignupPost(variant: AuthVariant)(using BodyContext[?]) =
    NoTor:
      Firewall:
        WithProxy: _ ?=>
          if HTTPRequest.isLichobile(ctx.req)
          then
            BadRequest:
              jsonError:
                Json.obj("username" -> List("Please use our new mobile app! https://lixiangqi.com/app"))
          else
            limit.enumeration.signup(rateLimited):
              import Signup.Result.*
              env.security.signup
                .website(ctx.blind, simpleSignup, externalSignup)
                .flatMap:
                  case RateLimited | ForbiddenNetwork | SimpleSignupDuplicate =>
                    t3Counter(_.signup.failure("rateLimit"))
                    rateLimited
                  case TurnstileFail | EmailCodeInvalid =>
                    t3Counter(_.signup.failure("turnstile"))
                    val f = forms.signup.full(simpleSignup, external = externalSignup.isDefined)
                    val form = f.form.withGlobalError("Invalid captcha")
                    BadRequest.page(signupPage(variant, form, f.simple))
                  case FormInvalid(err) =>
                    t3Counter(_.signup.failure("form"))
                    val f = forms.signup.full(simpleSignup, external = externalSignup.isDefined)
                    BadRequest.page(signupPage(variant, err, f.simple))
                  case ConfirmEmail(user, email) =>
                    clearExternalSignup()
                    t3Counter(_.signup.step("emailConfirm"))
                    for cookie <- EmailConfirm.cookie.newSession(
                        env.security.lilaCookie,
                        env.user.repo,
                        user,
                        email
                      )
                    yield redirectWithReferrer(routes.Auth.checkYourEmail).withCookies(cookie)
                  case AllSet(user, email) =>
                    clearExternalSignup()
                    t3Counter(_.signup.success)
                    welcome(user, email, sendWelcomeEmail = true) >> redirectNewUser(user)

  private def signupPage(variant: AuthVariant, form: Form[?], simple: Boolean)(using
      Context,
      TurnstilePublicConfig
  ) =
    given Option[AuthCustomUi] = authCustomUi(variant)
    variant match
      case AuthVariant.Takex3 => views.authTakex3.signup(form, simple)
      case AuthVariant.Lichess =>
        views.auth.signup(
          form,
          simple,
          external = externalSignup.isDefined,
          providerEmail = externalSignup.flatMap(_.verifiedEmail).map(_.value)
        )

  private[controllers] def welcome(user: UserModel, email: EmailAddress, sendWelcomeEmail: Boolean)(using
      ctx: Context
  ): Funit =
    garbageCollect(user)(email)
    if sendWelcomeEmail then env.mailer.automaticEmail.welcomeEmail(user, email)
    env.mailer.automaticEmail.welcomePM(user)
    env.pref.api.saveNewUserPrefs(user, ctx.req)

  private def garbageCollect(user: UserModel)(email: EmailAddress)(using ctx: Context) =
    env.security.garbageCollector.delay(user, email, ctx.req, quickly = lila.web.AnnounceApi.get.isDefined)

  def checkYourEmail = Open:
    RedirectToProfileIfLoggedIn:
      EmailConfirm.cookie.get(ctx.req) match
        case None => Ok.async(accountC.renderCheckYourEmail)
        case Some(userEmail) =>
          env.user.repo
            .exists(userEmail.username)
            .flatMap:
              if _ then Ok.async(accountC.renderCheckYourEmail)
              else Redirect(routes.Auth.signup).withCookies(env.security.lilaCookie.newSession)

  // after signup and before confirmation
  def fixEmail = OpenBody:
    EmailConfirm.cookie.get(ctx.req).so { userEmail =>
      forms.preloadEmailDns() >>
        bindForm(forms.fixEmail(userEmail.email))(
          err => BadRequest.page(views.auth.checkYourEmail(userEmail.email.some, err.some)),
          email =>
            env.user.repo
              .byId(userEmail.username)
              .flatMap:
                _.fold(Redirect(routes.Auth.signup).toFuccess): user =>
                  val correction = userEmail.copy(email = email)
                  EmailConfirmRateLimit(correction, ctx.req, rateLimited):
                    EmailConfirm.cookie
                      .proof(ctx.req)
                      .so(proof => env.user.repo.correctEmail(user.id, userEmail.email, email, proof))
                      .flatMap:
                        if _ then
                          lila.mon.email.send.fix.increment()
                          for
                            _ <- env.security.emailConfirm.send(user, email)
                            cookie <- EmailConfirm.cookie
                              .newSession(env.security.lilaCookie, env.user.repo, user, email)
                          yield redirectWithReferrer(routes.Auth.checkYourEmail).withCookies(cookie)
                        else Redirect(routes.Auth.login)
        )
    }

  private def redirectWithReferrer(call: Call)(using referrer: Option[ValidReferrer]) =
    Redirect(call.url, referrer.so(r => Map("referrer" -> List(r.value))))

  def signupConfirmEmail(token: String) = Open:
    env.security.emailConfirm.dryTest(token).flatMap(emailConfirmResult(token))

  def signupConfirmEmailPost(token: String) = OpenBody { ctx ?=>
    def confirm = env.security.emailConfirm.confirm(token).flatMap(emailConfirmResult(token))
    if !ctx.isAuth then confirm
    else
      env.security.emailConfirm
        .dryTest(token)
        .flatMap:
          case EmailConfirm.Result.NeedsConfirm(user)
              if AccountConfirmation.accepted(ctx.userId, user.id, ctx.body) =>
            confirm
          case result => emailConfirmResult(token)(result)
  }

  private def emailConfirmResult(
      token: String
  )(using ctx: Context): EmailConfirm.Result => Fu[Result] =
    case EmailConfirm.Result.NotFound =>
      lila.mon.user.register.confirmEmailResult(false).increment()
      notFound
    case EmailConfirm.Result.NeedsConfirm(user) =>
      Ok.page(views.auth.signupConfirm(user, token)).map(_.noCache)
    case EmailConfirm.Result.AlreadyConfirmed(user) =>
      if ctx.is(user) then Redirect(routes.User.show(user.username))
      else Redirect(routes.Auth.login)
    case EmailConfirm.Result.JustConfirmed(user) =>
      t3Counter(_.signup.success)
      lila.mon.user.register.confirmEmailResult(true).increment()
      for
        email <- env.user.repo.email(user.id)
        _ <- email.so: email =>
          authLog(user.username, email.some, "Confirmed email")
          welcome(user, email, sendWelcomeEmail = false)
        res <- redirectNewUser(user)
      yield res

  private def redirectNewUser(user: UserModel)(using Context) =
    api
      .saveAuthentication(user.id, ctx.mobileApiVersion, pwned = IsPwned.No)
      .flatMap: sessionId =>
        authenticateCookie(sessionId, remember = true):
          Redirect(referrerOr(routes.User.show(user.username)))
            .flashSuccess(I18nKey.web.flashAuthWelcomeYourAccountIsNowActive.txt()(using ctx.translate))
      .recoverWith(authRecovery)

  def setFingerPrint(fp: String, ms: Int) = Auth { ctx ?=> me ?=>
    lila.mon.http.fingerPrint.record(ms)
    api
      .setFingerPrint(ctx.req, FingerPrint(fp))
      .logFailure(logger, _ => s"FP ${HTTPRequest.print(ctx.req)} $fp")
      .flatMapz { hash =>
        (!me.lame).so(for
          otherIds <- api.recentUserIdsByFingerHash(hash).map(_.filterNot(_.is(me)))
          _ <- (otherIds.sizeIs >= 2).so(env.user.repo.countLameOrTroll(otherIds).flatMap {
            case nb if nb >= 2 && nb >= otherIds.size / 2 => env.report.api.autoAltPrintReport(me)
            case _ => funit
          })
        yield ())
      }
      .inject(NoContent)
  }

  private def renderPasswordReset(
      form: Option[Form[PasswordReset]],
      fail: Option[String],
      variant: AuthVariant
  )(using Context) =
    renderAsync:
      passwordResetPage(variant, form | env.security.forms.passwordReset, fail)

  def passwordReset = Open:
    renderPasswordReset(none, fail = none, AuthVariant.Lichess).map { Ok.rendered(_) }

  def passwordResetTakex3 = Open:
    withTakex3Referrer(routes.Auth.passwordReset):
      renderPasswordReset(none, fail = none, AuthVariant.Takex3).map { Ok.rendered(_) }

  def passwordResetApply = OpenBody:
    servePasswordResetApply(AuthVariant.Lichess)

  def passwordResetApplyTakex3 = OpenBody:
    withTakex3Referrer(routes.Auth.passwordReset):
      servePasswordResetApply(AuthVariant.Takex3)

  private val resetAddressKey = "passwordResetEmail"

  private def servePasswordResetApply(variant: AuthVariant)(using BodyContext[?]) =
    def badRequest(msg: String): Fu[Result] =
      renderPasswordReset(none, fail = msg.some, variant).map(BadRequest.rendered(_))
    env.security.turnstile
      .verify()
      .flatMap:
        if _ then
          forms.passwordReset
            .bindFromRequest()
            .fold(
              err => renderPasswordReset(err.some, fail = "".some, variant).map { BadRequest.rendered(_) },
              data =>
                env.security.accountRecovery
                  .resets[Result](data.email, req.ipAddress, badRequest("Too many requests"))(submitted =>
                    redirectWithReferrer(passwordResetSentRoute(variant))
                      .flashing(resetAddressKey -> submitted.value)
                      .hasPersonalData
                  )(
                    env.user.repo
                      .recoverableWithEmail(data.email.normalize)
                      .addEffect: found =>
                        lila.mon.user.auth
                          .passwordResetRequest(if found.isDefined then "success" else "noEmail")
                          .increment()
                  ): (user, stored) =>
                    env.security.passwordReset.send(user, stored, origin = passwordResetOrigin(variant))
            )
        else badRequest("Invalid captcha")

  private def passwordResetPage(variant: AuthVariant, form: Form[?], fail: Option[String])(using
      Context,
      TurnstilePublicConfig
  ) =
    given Option[AuthCustomUi] = authCustomUi(variant)
    variant match
      case AuthVariant.Takex3 => views.authTakex3.passwordReset(form, fail)
      case AuthVariant.Lichess => views.auth.passwordReset(form, fail)

  private def passwordResetSentRoute(variant: AuthVariant) =
    variant match
      case AuthVariant.Takex3 => routes.Auth.passwordResetSentTakex3
      case AuthVariant.Lichess => routes.Auth.passwordResetSent

  private def passwordResetOrigin(variant: AuthVariant) =
    variant match
      case AuthVariant.Takex3 => PasswordResetService.Origin.Takex3
      case AuthVariant.Lichess => PasswordResetService.Origin.Lichess

  def passwordResetSent = Open:
    passwordResetSentPage(AuthVariant.Lichess)

  def passwordResetSentTakex3 = Open:
    withTakex3Referrer(routes.Auth.passwordResetSent):
      passwordResetSentPage(AuthVariant.Takex3)

  private def passwordResetSentPage(variant: AuthVariant)(using Context, Option[ValidReferrer]) =
    req.flash.get(resetAddressKey).flatMap(EmailAddress.from) match
      case None =>
        val form = variant match
          case AuthVariant.Lichess => routes.Auth.passwordReset
          case AuthVariant.Takex3 => routes.Auth.passwordResetTakex3
        redirectWithReferrer(form).toFuccess
      case Some(email) =>
        val page = variant match
          case AuthVariant.Lichess => views.auth.passwordResetSent(email.value)
          case AuthVariant.Takex3 =>
            given Option[AuthCustomUi] = takex3Client.design
            views.authTakex3.passwordResetSent(email.value)
        Ok.page(page).map(_.hasPersonalData)

  def passwordResetConfirm(token: String) = Open:
    servePasswordResetConfirm(token, AuthVariant.Lichess)

  def passwordResetConfirmTakex3(token: String) = Open:
    servePasswordResetConfirm(token, AuthVariant.Takex3)

  private def servePasswordResetConfirm(token: String, variant: AuthVariant)(using Context) =
    given Option[AuthCustomUi] = authCustomUi(variant)
    env.security.passwordReset
      .preview(token)
      .map2(_._1)
      .flatMap:
        case None =>
          lila.mon.user.auth.passwordResetConfirm("tokenFail").increment()
          notFound
        case Some(user) if user.enabled.no || AccountConfirmation.switchFrom(user).isDefined =>
          accountCodePreview(user, resetTitle(user), resetTarget(token, variant))
        case Some(user) => resetPasswordForm(user, token, variant)

  def passwordResetConfirmApply(token: String) = OpenBody:
    servePasswordResetConfirmApply(token, AuthVariant.Lichess)

  def passwordResetConfirmApplyTakex3(token: String) = OpenBody:
    servePasswordResetConfirmApply(token, AuthVariant.Takex3)

  private def servePasswordResetConfirmApply(token: String, variant: AuthVariant)(using ctx: BodyContext[?]) =
    given Option[AuthCustomUi] = authCustomUi(variant)
    env.security.passwordReset
      .preview(token)
      .flatMap:
        case None =>
          lila.mon.user.auth.passwordResetConfirm("tokenPostFail").increment()
          notFound
        case Some((user, proof)) if user.enabled.no =>
          confirmAccountCode(fuccess(Some(user)), resetTitle(user), resetTarget(token, variant))(
            env.security.accountRecovery.appeal(user, Some(submittedCode), proof)
          )(notFound)(_ => authenticateAppealUser(user, Redirect(_)))
        case Some((user, _)) if !AccountConfirmation.accepted(ctx.userId, user.id, ctx.body) =>
          accountCodePreview(user, resetTitle(user), resetTarget(token, variant))
        case Some((user, _))
            if AccountConfirmation
              .switchFrom(user)
              .isDefined && !AccountConfirmation.hasField(ctx.body, "newPasswd1") =>
          resetPasswordForm(user, token, variant)
        case Some((user, proof)) =>
          given Me = Me(user)
          val form = forms.passwdResetForMe
          def invalid(err: Form[?]) =
            BadRequest.page(passwordResetConfirmPage(variant, token, err, formOk = false.some)).map(_.noCache)
          bindForm(form)(
            invalid,
            data =>
              HasherRateLimit:
                env.security.accountRecovery
                  .reset(user, ClearPassword(data.newPasswd1), data.token, proof)
                  .flatMap:
                    case Recovery.Expired => notFound
                    case Recovery.Challenge(_) =>
                      invalid(form.withError("token", "invalidAuthenticationCode"))
                    case Recovery.Confirmed(_) =>
                      env.mailer.automaticEmail.passwordChanged(user).logFailure(logger)
                      for
                        _ <- env.oAuth.tokenApi.revokeAllByUser(user.id)
                        _ <- env.mod.logApi.setPassword
                        confirmed <- env.user.repo.setEmailConfirmed(user.id)
                        _ <- confirmed.so:
                          welcome(user, _, sendWelcomeEmail = false)
                        _ <- env.security.store.closeAllSessionsOf(user.id)
                        _ <- env.push.browserSub.unsubscribeByUser(user)
                        _ <- env.push.unregisterDevices(user)
                        result <- passwordResetSuccessResult(variant)
                        res <- authenticateUser(
                          user,
                          remember = true,
                          pwned = IsPwned.No,
                          result = result.some
                        )
                      yield
                        lila.mon.user.auth.passwordResetConfirm("success").increment()
                        res
          )

  private def resetTitle(user: UserModel)(using Context) =
    if AccountConfirmation.switchFrom(user).isDefined then I18nKey.site.passwordReset.txt()
    else I18nKey.site.confirmIdentity.txt()

  private def resetTarget(token: String, variant: AuthVariant) = variant match
    case AuthVariant.Takex3 => routes.Auth.passwordResetConfirmApplyTakex3(token)
    case AuthVariant.Lichess => routes.Auth.passwordResetConfirmApply(token)

  private def resetPasswordForm(user: UserModel, token: String, variant: AuthVariant)(using
      Context,
      Option[AuthCustomUi]
  ) =
    given Me = Me(user)
    authLog(user.username, none, "Reset password")
    lila.mon.user.auth.passwordResetConfirm("tokenOk").increment()
    Ok.page(passwordResetConfirmPage(variant, token, forms.passwdResetForMe)).map(_.noCache)

  private def passwordResetConfirmPage(
      variant: AuthVariant,
      token: String,
      form: Form[?],
      formOk: Option[Boolean] = none
  )(using Context, Me, Option[AuthCustomUi]) =
    variant match
      case AuthVariant.Takex3 => views.authTakex3.passwordResetConfirm(token, form)
      case AuthVariant.Lichess => views.auth.passwordResetConfirm(token, form, formOk)

  private def passwordResetSuccessResult(variant: AuthVariant)(using Context, Option[AuthCustomUi]) =
    variant match
      case AuthVariant.Takex3 =>
        renderPage(views.authTakex3.passwordResetSuccess).map(page => Ok.rendered(page))
      // The reset link is no longer valid after the password changes.
      case AuthVariant.Lichess => fuccess(Redirect(routes.Lobby.home))

  private def renderMagicLink(form: Option[Form[MagicLink]], fail: Boolean)(using
      Context,
      Option[ValidReferrer]
  ) =
    views.auth.magicLink(form | env.security.forms.magicLink, fail)

  def magicLink = Open:
    Firewall:
      Ok.async(renderMagicLink(none, fail = false))

  def magicLinkApply = OpenBody:
    Firewall:
      env.security.turnstile.verify().flatMap {
        if _ then
          forms.magicLink
            .bindFromRequest()
            .fold(
              err => BadRequest.async(renderMagicLink(err.some, fail = true)),
              data =>
                env.security.accountRecovery
                  .links[Result](data.email, req.ipAddress, rateLimited)(_ =>
                    Redirect(routes.Auth.magicLinkSent)
                  )(
                    env.user.repo.recoverableWithEmail(data.email.normalize)
                  )(env.security.loginToken.send)
            )
        else BadRequest.async(renderMagicLink(none, fail = true))
      }

  def magicLinkSent = Open:
    Ok.page(views.auth.magicLinkSent)

  private[controllers] def submittedCode(using BodyContext[?]): TotpToken =
    forms.accountCode.bindFromRequest().value.getOrElse(TotpToken(""))

  private def codeForm(invalid: Boolean) =
    if invalid then forms.accountCode.withError("token", "invalidAuthenticationCode")
    else forms.accountCode

  private[controllers] def accountCodePreview(user: UserModel, title: String, action: Call)(using
      Context
  ): Fu[Result] =
    val switchFrom = AccountConfirmation.switchFrom(user)
    accountCodePage(
      title,
      action,
      switchFrom,
      invalid = false,
      requireCode = switchFrom.isEmpty && user.totpSecret.isDefined
    )

  private[controllers] def confirmAccountCode[A](
      preview: => Fu[Option[UserModel]],
      title: String,
      action: Call
  )(confirm: => Fu[Recovery[A]])(expired: => Fu[Result])(success: A => Fu[Result])(using
      ctx: BodyContext[?]
  ): Fu[Result] =
    def run(switchFrom: Option[Me]) =
      confirm.flatMap:
        case Recovery.Expired => expired
        case Recovery.Challenge(invalid) =>
          accountCodePage(title, action, switchFrom, invalid, requireCode = true)
        case Recovery.Confirmed(value) => success(value)
    if !ctx.isAuth then run(None)
    else
      preview.flatMap:
        case None => expired
        case Some(user) if !AccountConfirmation.accepted(ctx.userId, user.id, ctx.body) =>
          accountCodePreview(user, title, action)
        case Some(user) =>
          val switchFrom = AccountConfirmation.switchFrom(user)
          if switchFrom.isDefined && user.totpSecret.isDefined && !AccountConfirmation.hasField(
              ctx.body,
              "token"
            )
          then accountCodePage(title, action, switchFrom, invalid = false, requireCode = true)
          else run(switchFrom)

  private def accountCodePage(
      title: String,
      action: Call,
      switchFrom: Option[Me],
      invalid: Boolean,
      requireCode: Boolean
  )(using Context): Fu[Result] =
    (if invalid then BadRequest else Ok)
      .page(
        views.auth.accountCodeConfirmation(title, action, requireCode.option(codeForm(invalid)), switchFrom)
      )
      .map(_.noCache)

  def loginWithToken(token: String) = Open:
    serveLoginLink(token, None)

  def loginWithTokenPost(token: String) = OpenBody:
    serveLoginLink(token, Some(submittedCode))

  private def serveLoginLink(token: String, submitted: Option[TotpToken])(using Context): Fu[Result] =
    if ctx.isAuth then Redirect(referrerOr(routes.Lobby.home)).toFuccess
    else
      Firewall:
        env.security.loginToken
          .preview(token)
          .flatMap:
            case None => expiredLoginLink
            case Some(user) =>
              def prompt(invalid: Boolean) =
                (if invalid then BadRequest else Ok)
                  .page(views.auth.tokenLoginConfirmation(user, token, codeForm(invalid)))
                  .map(_.noCache)
              submitted match
                case None => prompt(false)
                case Some(code) =>
                  env.security.loginToken
                    .confirm(token, user, code)
                    .flatMap:
                      case Recovery.Expired => expiredLoginLink
                      case Recovery.Challenge(invalid) => prompt(invalid)
                      case Recovery.Confirmed(u) if u.enabled.yes =>
                        authenticateUser(u, remember = true, pwned = IsPwned.No)
                      case Recovery.Confirmed(u) => authenticateAppealUser(u, Redirect(_))

  private def expiredLoginLink(using Context): Fu[Result] =
    BadRequest.page:
      import scalatags.Text.all.stringFrag
      views.site.message("This token has expired.")(stringFrag("Please go back and try again."))

  def check = OpenOrScoped() { ctx ?=>
    ctx.me match
      case Some(me) =>
        val tier =
          if me.is(UserId.lichess) then 4
          else if me.isVerified then 2
          else 1
        NoContent.withHeaders(
          "X-User" -> me.userId.value,
          "X-Tier" -> tier.toString
        )
      case None => Unauthorized
  }

  def apiEmailValidate = ScopedBody() { _ ?=> me ?=>
    if me.isnt(UserId.t3) then notFound
    else bindForm(env.security.forms.signup.emailCheck)(jsonFormError, JsonOk(_))
  }

  private[controllers] object LoginRateLimit:
    def apply(id: UserIdOrEmail, req: RequestHeader)(run: RateLimit.Charge => Fu[Result])(using
        Context
    ): Fu[Result] =
      env.security.ipTrust
        .passwordCost(req)
        .flatMap: cost =>
          env.security.passwordHasher.rateLimit[Result](
            rateLimited,
            enforce = env.net.rateLimit,
            ipCost = cost
          )(id, req)(run)

  private[controllers] def HasherRateLimit(run: => Fu[Result])(using me: Me, ctx: Context): Fu[Result] =
    env.security.ipTrust
      .passwordCost(req)
      .flatMap: cost =>
        env.security.passwordHasher.rateLimit[Result](
          rateLimited,
          enforce = env.net.rateLimit,
          ipCost = cost
        )(me.userId.into(UserIdOrEmail), req)(_ => run)

  private[controllers] def EmailConfirmRateLimit = EmailConfirm.rateLimit[Result]

  private[controllers] def RedirectToProfileIfLoggedIn(f: => Fu[Result])(using ctx: Context): Fu[Result] =
    ctx.me.fold(f)(me => Redirect(routes.User.show(me.username)))

private[controllers] object WebLogin:
  def apply(req: RequestHeader)(handleForm: => Fu[Result]): Fu[Result] =
    if HTTPRequest.isLichobile(req) then
      fuccess(
        Results.BadRequest(Json.obj("global" -> List("Please use our new mobile app! lixiangqi.com/app")))
      )
    else handleForm
