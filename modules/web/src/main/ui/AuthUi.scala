package lila.web
package ui

import play.api.data.Form

import lila.core.net.ValidReferrer
import lila.core.security.TurnstilePublicConfig
import lila.core.misc.AuthCustomUi
import lila.ui.*
import lila.ui.ScalatagsTemplate.{ *, given }

final class AuthUi(helpers: Helpers, flags: lila.core.user.FlagApi)(providers: () => List[(String, String)]):
  import helpers.{ *, given }

  private def addReferrer(url: String)(using referrer: Option[ValidReferrer]): String =
    referrer.fold(url)(ref => addQueryParam(url, "referrer", ref.value))

  private def providerButtons(using Translate, Option[ValidReferrer]) =
    lila.ui.ProviderUi(helpers).buttons(providers(), id => addReferrer(routes.ExternalAuth.start(id).url))

  private def logoOrConnection(using custom: Option[AuthCustomUi], translate: Translate) = custom match
    case None =>
      div(cls := "auth__brand")(
        span(cls := "auth__brand__logo", aria.hidden := "true"),
        span(cls := "auth__brand__name")("lixiangqi")
      )
    case Some(c) =>
      frag(customLogo(c), h2(cls := "oauth__connection__to-lichess")(trans.web.authConnectToLixiangqi.txt()))

  def customLogo(c: AuthCustomUi) =
    div(cls := "oauth__connection")(
      img(
        src := assetUrl(c.imagePath),
        alt := c.name,
        cls := "oauth__connection__service"
      ),
      div(cls := "oauth__connection__between"):
        iconTag(Icon.Checkmark)(cls := "oauth__connection__check")
      ,
      lila.ui.bits.logo
    )

  def entry(using ctx: Context, referrer: Option[ValidReferrer]) =
    Page(trans.site.signIn.txt())
      .css("bits.auth")
      .csp(_.withLoginProviders)
      .hrefLangs(lila.ui.LangPath(routes.Auth.login)):
        main(cls := "auth auth-entry box box-pad")(
          div(cls := "auth__brand")(span(cls := "auth__brand__logo", aria.hidden := "true")),
          h1(trans.site.welcomeToLiXiangQi()),
          p(cls := "auth-intro")(trans.site.signInOrCreateAccount()),
          providerButtons,
          div(cls := "or-separator")(span(trans.site.orSeparator())),
          div(cls := "auth-links")(
            a(href := addReferrer(s"${routes.Auth.login.url}?method=password"))(
              trans.site.signInWithPassword()
            ),
            a(href := addReferrer(s"${routes.Auth.signup.url}?method=email"))(
              trans.site.createAccountWithEmail()
            )
          )
        )

  private def backToMethods(using Translate, Option[ValidReferrer]) =
    p(cls := "auth-footer")(a(href := addReferrer(routes.Auth.login.url))(trans.site.otherSignInOptions()))

  def login(form: Form[?], isRememberMe: Boolean = true)(using
      TurnstilePublicConfig,
      Option[ValidReferrer]
  )(using ctx: Context, custom: Option[AuthCustomUi]) =
    given Translate = oauthClientLanguage
    Page(trans.site.signIn.txt())
      .js(esmInit("bits.auth", "login"))
      .css("bits.auth")
      .csp(_.withTurnstile)
      .hrefLangs(lila.ui.LangPath(routes.Auth.login)):
        main(cls := "auth auth-login box box-pad")(
          logoOrConnection,
          h1(trans.site.signInWithPassword()),
          postForm(
            cls := "form3",
            action := addReferrer(routes.Auth.authenticate.url)
          )(
            div(cls := "one-factor")(
              authGlobalError(form),
              form3.group(form("username"), trans.site.usernameOrEmail()): f =>
                div(cls := "text-wrapper")(
                  form3.input(f)(autofocus, required, autocomplete := "username", testId("username")),
                  clearFieldButton
                ),
              form3.passwordModified(form("password"), trans.site.password())(
                autocomplete := "current-password",
                testId("password")
              ),
              div(cls := "password-reset")(
                a(href := routes.Auth.passwordReset)(trans.site.passwordReset())
              ),
              if custom.isEmpty then
                div(cls := "login-remember form-check__container")(
                  form3.nativeCheckbox(
                    "login-remember-me",
                    "remember",
                    checked = isRememberMe
                  ),
                  label(cls := "form-label", `for` := "login-remember-me")(
                    trans.site.rememberMe()
                  )
                )
              else form3.hidden("remember", isRememberMe)
            ),
            div(cls := "two-factor none")(
              form3.group(
                form("token"),
                trans.tfa.authenticationOrRecovery(),
                help = Some(span(dataIcon := Icon.PhoneMobile)(trans.tfa.recoveryHint()))
              )(
                form3.recoveryTokenInput(_, mandatory = false)
              ),
              p(cls := "error none")(trans.web.authInvalidCode.txt())
            ),
            turnstile.widget(hidden = true),
            turnstile.submit(trans.site.signIn())(testId("login-submit"))
          ),
          p(cls := "auth-footer")(
            a(href := addReferrer(routes.Auth.magicLink.url))(trans.site.emailMeSignInLink())
          ),
          backToMethods
        )

  def signup(form: Form[?], simple: Boolean, external: Boolean = false, providerEmail: Option[String] = None)(
      using
      ctx: Context,
      custom: Option[AuthCustomUi]
  )(using TurnstilePublicConfig, Option[ValidReferrer]) =
    given Translate = oauthClientLanguage
    Page(trans.site.signUp.txt())
      .js(esmInit("bits.auth", "signup"))
      .js(fingerprintTag)
      .css("bits.auth")
      .csp(_.withTurnstile)
      .hrefLangs(lila.ui.LangPath(routes.Auth.signup)):
        main(
          cls := List(
            "auth auth-signup box box-pad" -> true,
            "auth-signup--simple" -> simple
          )
        )(
          logoOrConnection,
          h1(if external then trans.site.finishCreatingAccount() else trans.site.createAccountWithEmail()),
          external.option(
            postForm(cls := "auth-intro", action := routes.ExternalAuth.startExisting)(
              submitButton(cls := "button button-empty")(
                trans.site.signInToLinkExisting()
              )
            )
          ),
          postForm(
            id := "signup-form",
            enctype := "multipart/form-data",
            cls := "form3",
            action := addReferrer(routes.Auth.signupPost.url)
          )(
            authGlobalError(form),
            form3.group(
              form("username"),
              trans.site.username(),
              help = simple.not.option(if external then trans.site.externalSignupHelp()
              else trans.site.signupUsernameHint())
            ): f =>
              frag(
                div(cls := "text-wrapper")(
                  form3.input(f)(autofocus, required, autocomplete := "username"),
                  clearFieldButton
                ),
                p(cls := "error username-exists none")(trans.site.usernameAlreadyUsed())
              ),
            (!external).option(form3.group(form("password"), trans.site.password()): f =>
              frag(
                div(cls := "password-wrapper")(
                  form3.input(f, typ = "password")(required)(autocomplete := "new-password"),
                  form3.passwordRevealButton
                ),
                simple.option:
                  div(cls := "password-generator")(button(trans.web.authGenerateARandomPassword.txt()))
                ,
                form3.passwordComplexityMeter(trans.site.newPasswordStrength())(
                  cls := f.value.orZero.isEmpty.option("none")
                )
              )),
            if providerEmail.isDefined && !form.errors.exists(_.key == "email") && form("email").value
                .forall(providerEmail.contains)
            then
              frag(
                form3.hidden("email", providerEmail.get),
                p(cls := "form-help")(trans.site.recoveryEmailFromGoogle(providerEmail.get))
              )
            else
              form3.group(
                form("email"),
                trans.site.email(),
                help = simple.not.option(trans.site.signupEmailPromise())
              ): f =>
                div(cls := "text-wrapper")(
                  form3.input(f, typ = "email")(required, autocomplete := "email"),
                  clearFieldButton
                )
            ,
            input(id := "signup-fp-input", name := "fp", tpe := "hidden"),
            simple.not.option:
              div(cls := "form-group text", dataIcon := Icon.InfoCircle)(
                trans.site.computersAreNotAllowedToPlay(),
                br,
                small(
                  tosLink,
                  br,
                  trans.site.readAboutOur(
                    a(href := routes.Cms.menuPage(lila.core.id.CmsPageKey("privacy")))(
                      trans.site.privacyPolicy()
                    )
                  ),
                  br
                )
              )
            ,
            SignupCountryUi(helpers, flags)(form),
            SignupPictureUi(helpers)(form),
            agreement(form("agreement"), form.errors.exists(_.key.startsWith("agreement."))),
            simple.not.option(turnstile.widget(hidden = true)),
            turnstile.submit(trans.site.signUp()),
            simple.option(small(cls := "form-help")(tosLink))
          ),
          if external then
            postForm(cls := "auth-footer", action := routes.ExternalAuth.cancel)(
              submitButton(cls := "button button-empty")(trans.site.otherSignInOptions())
            )
          else backToMethods
        )

  private def tosLink(using Translate) = trans.site.byRegisteringYouAgreeToBeBoundByOur(
    a(href := routes.Cms.tos)(trans.site.termsOfService())
  )

  def checkYourEmail(
      email: Option[EmailAddress],
      form: Option[Form[?]] = None
  )(using Context, Option[ValidReferrer]) =
    Page(trans.web.authCheckYourEmail.txt())
      .css("bits.email-confirm")
      .js(esmInitBit("validateEmail")):
        main(
          cls := s"page-small box box-pad email-confirm ${
              if form.exists(_.hasErrors) then "error" else "anim"
            }"
        )(
          boxTop(h1(cls := "is-green text", dataIcon := Icon.Checkmark)(trans.site.checkYourEmail())),
          p(trans.site.weHaveSentYouAnEmailClickTheLink()),
          h2(trans.web.authNotReceivingIt.txt()),
          ol(
            li(h3(trans.site.ifYouDoNotSeeTheEmailCheckOtherPlaces())),
            email.map { email =>
              li(
                h3(trans.web.authMakeSureYourEmailAddressIsCorrect.txt()),
                br,
                br,
                postForm(action := addReferrer(routes.Auth.fixEmail.url))(
                  input(
                    id := "new-email",
                    tpe := "email",
                    required,
                    name := "email",
                    value := form.flatMap(_("email").value).getOrElse(email.value),
                    pattern := s"^((?!^${email.value}$$).)*$$",
                    size := 40
                  ),
                  " ",
                  submitButton(cls := "button")(trans.web.authChangeEmail.txt()),
                  form.map: f =>
                    errMsg(f("email"))
                )
              )
            },
            li(
              h3(trans.web.authWaitUpTo5Minutes.txt()),
              br,
              trans.web.authDeliveryTime.txt()
            ),
            li(
              h3(trans.web.authStillNotGettingIt.txt()),
              br,
              trans.web.authConfirmAddressPrompt.txt(),
              br,
              trans.web.authWaitedPrompt.txt(),
              br,
              trans.web.authProceedIfConfirmed(
                a(href := routes.Account.emailConfirmHelp)(trans.web.authProceedToThisPageToSolveThe.txt())
              )
            )
          )
        )

  def signupConfirm(
      user: User,
      token: String
  )(using Context, Option[ValidReferrer]) =
    val switchFrom = AccountConfirmation.switchFrom(user)
    Page(trans.site.signUp.txt())
      .css("bits.email-confirm")
      .css("bits.form3"):
        main(cls := "page-small box box-pad signup-confirm")(
          h1(iconFlair(Flair("activity.party-popper")), trans.onboarding.welcomeToLichess()),
          postForm(cls := "form3", action := addReferrer(routes.Auth.signupConfirmEmailPost(token).url)):
            switchFrom match
              case Some(current) => AccountConfirmation.actions(current, helpers)
              case None =>
                submitButton(cls := "button button-fat button-no-upper")(
                  trans.onboarding.logInAsUsername(user.username)
                )
        )

  def passwordReset(form: Form[?], fail: Option[String])(using TurnstilePublicConfig, Context) =
    Page(trans.site.passwordReset.txt())
      .css("bits.auth")
      .csp(_.withTurnstile):
        main(cls := "auth auth-signup box box-pad")(
          boxTop(
            h1(
              fail.isDefined.option(iconTag(Icon.X)(cls := "is-red")),
              trans.site.passwordReset()
            )
          ),
          postForm(cls := "form3", action := routes.Auth.passwordResetApply)(
            fail.map(p(cls := "error")(_)),
            form3.group(form("email"), trans.site.email())(
              form3.input(_, typ = "email")(autofocus, required, autocomplete := "email")
            ),
            turnstile.widget(),
            form3.action(form3.submit(trans.site.emailMeALink()))
          )
        )

  def passwordResetSent(email: String)(using Context) =
    Page(trans.site.passwordReset.txt()).css("bits.auth"):
      main(cls := "page-small box box-pad")(
        boxTop(h1(cls := "is-green text", dataIcon := Icon.Checkmark)(trans.site.checkYourEmail())),
        p(trans.site.weHaveSentYouAnEmailTo(email)),
        p(trans.site.ifYouDoNotGetTheEmail()),
        ul(cls := "checklist")(
          li(trans.site.checkAllEmailFolders()),
          li(trans.site.verifyYourAddress(email))
        )
      )

  def passwordResetConfirm(token: String, form: Form[?], ok: Option[Boolean] = None)(using
      Context
  )(using me: Me) =
    val switchFrom = AccountConfirmation.switchFrom(me.value)
    Page(if switchFrom.isDefined then trans.site.changePassword.txt()
    else s"${me.username} - ${trans.site.changePassword.txt()}")
      .css("bits.auth")
      .js(esmInit("bits.auth", "reset")):
        main(cls := "auth page-small box box-pad")(
          boxTop(
            (ok match
              case Some(true) => h1(cls := "is-green text", dataIcon := Icon.Checkmark)
              case Some(false) => h1(cls := "is-red text", dataIcon := Icon.X)
              case _ => h1
            )(
              switchFrom.isEmpty.option(frag(userLink(me, withOnline = false), " - ")),
              trans.site.changePassword()
            )
          ),
          postForm(cls := "form3", action := routes.Auth.passwordResetConfirmApply(token))(
            form3.passwordModified(form("newPasswd1"), trans.site.newPassword())(
              autofocus,
              autocomplete := "new-password"
            ),
            form3.passwordComplexityMeter(trans.site.newPasswordStrength()),
            form3.passwordModified(form("newPasswd2"), trans.site.newPasswordAgain())(
              autocomplete := "new-password"
            ),
            me.totpSecret.isDefined.option(form3.recoveryCodeField(form("token"))),
            form3.globalError(form),
            switchFrom match
              case Some(current) => AccountConfirmation.actions(current, helpers)
              case None => form3.action(form3.submit(trans.site.changePassword()))
          )
        )

  def magicLink(form: Form[?], fail: Boolean)(using Context, TurnstilePublicConfig, Option[ValidReferrer]) =
    Page(trans.web.authLogInByEmail.txt())
      .css("bits.auth")
      .csp(_.withTurnstile):
        main(cls := "auth auth-signup box box-pad")(
          boxTop(
            h1(
              fail.option(iconTag(Icon.X)(cls := "is-red")),
              trans.web.authLogInByEmail.txt()
            )
          ),
          p(trans.web.authWeWillSendYouAnEmailContaining.txt()),
          postForm(cls := "form3", action := addReferrer(routes.Auth.magicLinkApply.url))(
            form3.group(form("email"), trans.site.email())(
              form3.input(_, typ = "email")(autofocus, required, autocomplete := "email")
            ),
            turnstile.widget(),
            form3.action(form3.submit(trans.site.emailMeALink()))
          )
        )

  def magicLinkSent(using Context) =
    Page(trans.site.logInByEmail.txt()):
      main(cls := "page-small box box-pad")(
        boxTop(h1(cls := "is-green text", dataIcon := Icon.Checkmark)(trans.site.checkYourEmail())),
        p(trans.site.sentEmailWithLink()),
        p(trans.site.ifYouDoNotSeeTheEmailCheckOtherPlaces())
      )

  def accountCodeConfirmation(
      title: String,
      target: play.api.mvc.Call,
      form: Option[Form[?]],
      switchFrom: Option[Me]
  )(using
      Context
  ) =
    Page(title).css("bits.form3"):
      main(cls := "page-small box box-pad")(
        boxTop(h1(title)),
        postForm(cls := "form3", action := target)(
          form.map(fields => form3.recoveryCodeField(fields("token"))),
          switchFrom match
            case Some(current) => AccountConfirmation.actions(current, helpers)
            case None =>
              form3.actions(
                a(href := routes.Lobby.home)(trans.site.cancel()),
                form3.submit(if form.isDefined then trans.site.verifyAndContinue() else title)
              )
        )
      )

  def tokenLoginConfirmation(user: User, token: String, form: Form[?])(using Context, Option[ValidReferrer]) =
    Page(trans.web.authConfirmLoginAs.txt(user.username)).css("bits.form3"):
      main(cls := "page-small box box-pad")(
        boxTop(h1(trans.web.authConfirmLoginAs(userLink(user)))),
        postForm(cls := "form3", action := addReferrer(routes.Auth.loginWithTokenPost(token).url))(
          user.totpSecret.isDefined.option(form3.recoveryCodeField(form("token"))),
          form3.actions(
            a(href := routes.Lobby.home)(trans.site.cancel()),
            submitButton(cls := "button")(trans.web.authConfirmUsername.txt(user.username))
          )
        )
      )

  def checkYourEmailBanner(user: UserName, email: EmailAddress)(using Translate) =
    div(cls := "email-confirm-banner")(
      span(trans.web.authSignupEmailBanner.txt(user, email.conceal)),
      a(href := routes.Auth.checkYourEmail)(trans.web.authNeedHelp.txt())
    )

  def pubOrTor(using Translate) =
    Page(trans.web.authPublicProxy.txt()):
      main(cls := "page-small box box-pad")(
        boxTop(h1(cls := "text")(trans.web.authOoops.txt())),
        p(trans.web.authSorryYouCantSignupToLixiangqiThrough.txt()),
        p(trans.web.authYouCanPlayTrainAndUseAlmost.txt())
      )

  def logout(using Context) =
    Page(trans.site.logOut.txt()):
      main(cls := "page-small box box-pad")(
        h1(cls := "box__top")(trans.site.logOut()),
        form(action := routes.Auth.logout, method := "post")(
          button(cls := "button button-red", tpe := "submit")(trans.site.logOut.txt())
        )
      )

  private def agreement(form: play.api.data.Field, error: Boolean)(using Context) =
    div(cls := "form-group agreement")(
      error.option(p:
        strong(cls := "error"):
          trans.web.authAgreementRequired.txt()),
      agreements.map: (field, text) =>
        form3.checkboxGroup(form(field), text)
    )

  private def agreements(using Context) = List(
    "assistance" -> trans.site.agreementAssistance(),
    "nice" -> trans.site.agreementNice(),
    "account" -> trans.site.agreementMultipleAccounts(a(href := routes.Cms.tos)(trans.site.termsOfService()))
  )

  private def authGlobalError(form: Form[?])(using Translate): Option[Frag] =
    form.globalError.map: err =>
      div(cls := "form-group is-invalid auth-global-error")(
        span(cls := "text", dataIcon := Icon.CautionCircle)(transKey(trans(err.message), err.args))
      )

  private def clearFieldButton(using Context) =
    button(
      cls := "text-clear",
      tpe := "button",
      dataIcon := Icon.Cancel,
      title := trans.site.clearField.txt(),
      aria.label := trans.site.clearField.txt(),
      tabindex := -1
    )

  private def oauthClientLanguage(using orig: Translate, custom: Option[AuthCustomUi]): Translate =
    custom.fold(orig): c =>
      orig.translator.to(c.lang)
