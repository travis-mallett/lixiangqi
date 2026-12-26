package lila.pref
package ui

import play.api.data.Form

import lila.ui.*

import ScalatagsTemplate.{ *, given }

final class TwoFactorUi(helpers: Helpers, ui: AccountUi)(
    domain: lila.core.config.NetDomain
):
  import helpers.{ *, given }
  import trans.tfa as trt

  def setup(form: Form[?], passwordless: Boolean)(using Context)(using me: Me) =
    val secret = form("secret").value.orZero
    ui.AccountPage(s"${me.username} - ${trt.twoFactorAuth.txt()}", "twofactor")
      .js(Esm("bits.qrcode")):
        div(cls := "twofactor box box-pad")(
          h1(cls := "box__top")(trt.twoFactorAuth()),
          standardFlash,
          postForm(cls := "form3", action := routes.Account.setupTwoFactor)(
            div(cls := "form-group")(trt.twoFactorHelp()),
            div(cls := "form-group")(
              p(trt.twoFactorAppRecommend()),
              p(
                strong("Android"),
                " : ",
                fragList(
                  List(
                    a(href := "https://2fas.com/")("2FAS"),
                    a(href := "https://getaegis.app/")(trans.web.prefAegisAuthenticator.txt()),
                    a(href := "https://stratumauth.com/")(trans.web.prefStratum.txt())
                  )
                )
              ),
              p(strong("iOS"), " : ", a(href := "https://2fas.com/")("2FAS"))
            ),
            div(cls := "form-group")(trt.scanTheCode()),
            qrcode(Url(s"otpauth://totp/${domain}:${me.userId}?secret=${secret}&issuer=${domain}")),
            div(cls := "form-group"):
              trt.ifYouCannotScanEnterX:
                span(cls := "redacted")(secret)
            ,
            div(cls := "form-group explanation")(trt.enterPassword()),
            form3.hidden(form("secret")),
            ui.passwordField(form("passwd"), trans.site.password(), passwordless)(
              autofocus,
              autocomplete := "current-password"
            ),
            form3.group(form("token"), trt.authenticationCode())(form3.totpTokenInput),
            form3.globalError(form),
            div(cls := "form-group")(trt.recoverySetup()),
            form3.action(form3.submit(trt.enableTwoFactor()))
          )
        )

  def disable(form: Form[?], passwordless: Boolean)(using Context)(using me: Me) =
    ui.AccountPage(s"${me.username} - ${trt.twoFactorAuth.txt()}", "twofactor"):
      div(cls := "twofactor box box-pad")(
        boxTop(
          h1(
            iconTag(Icon.Checkmark)(cls := "is-green text"),
            trt.twoFactorEnabled()
          )
        ),
        standardFlash,
        postForm(cls := "form3", action := routes.Account.disableTwoFactor)(
          p(trt.recoveryHint()),
          ui.passwordField(form("passwd"), trans.site.password(), passwordless)(
            autocomplete := "current-password"
          ),
          form3.group(form("token"), trt.authenticationOrRecovery())(form3.recoveryTokenInput(_)),
          form3.globalError(form),
          p(trt.replaceRecoveryCodes()),
          form3.actions(
            form3.submit(trt.newRecoveryCodes(), icon = None)(
              attr("formaction") := routes.Account.regenerateRecoveryCodes.url
            ),
            form3.submit(trt.disableTwoFactor(), icon = None)(cls := "button-red")
          )
        )
      )

  def recovery(codes: List[String])(using Context)(using me: Me) =
    ui.AccountPage(s"${me.username} - ${trt.recoveryCodes.txt()}", "twofactor"):
      div(cls := "twofactor box box-pad")(
        h1(cls := "box__top")(trt.recoveryCodes()),
        p(trt.saveRecoveryCodes()),
        ul(cls := "recovery-codes", dir := "ltr")(codes.map(c => li(code(c)))),
        form3.action(a(cls := "button", href := routes.Account.twoFactor)(trans.site.ok()))
      )
