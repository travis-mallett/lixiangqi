package lila.app

import play.api.mvc.Call

import lila.core.id.TitleRequestId

class NavigationRoutesTest extends munit.FunSuite:
  test("issued links retain their URLs with a GET landing page and a distinct POST action"):
    val token = "confirmation"
    def link(url: String, preview: Call, submit: Call) =
      assertEquals(preview.method, "GET", url)
      assertEquals(preview.url, url)
      assertEquals(submit.method, "POST", url)
      assertEquals(submit.url, url)

    link(
      s"/account/email/confirm/$token",
      routes.Account.emailConfirm(token),
      routes.Account.emailConfirmPost(token)
    )
    link(
      s"/account/reopen/login/$token",
      routes.Account.reopenLogin(token),
      routes.Account.reopenLoginPost(token)
    )
    link(
      s"/password/reset/confirm/$token",
      routes.Auth.passwordResetConfirm(token),
      routes.Auth.passwordResetConfirmApply(token)
    )
    link(
      s"/password/reset/takex3/confirm/$token",
      routes.Auth.passwordResetConfirmTakex3(token),
      routes.Auth.passwordResetConfirmApplyTakex3(token)
    )
    link(
      s"/signup/confirm/$token",
      routes.Auth.signupConfirmEmail(token),
      routes.Auth.signupConfirmEmailPost(token)
    )
    link(s"/auth/token/$token", routes.Auth.loginWithToken(token), routes.Auth.loginWithTokenPost(token))
    link("/logout", routes.Auth.logoutGet, routes.Auth.logout)
    link(
      s"/auth/external/mobile/$token",
      routes.ExternalAuth.nativeStart(token),
      routes.ExternalAuth.nativeStartPost(token)
    )
    link(
      s"/account/login-methods/change/$token",
      routes.ExternalAuth.change(token),
      routes.ExternalAuth.changeApply(token)
    )
    link("/report/list/all", routes.Report.listWithFilter("all"), routes.Report.selectFilter("all"))

  test("session, moderator and title actions use dedicated POST routes"):
    val title = TitleRequestId("request")
    List(
      routes.Account.security,
      routes.Mod.emailConfirmGet,
      routes.TitleVerify.show(title),
      routes.Relation.following(UserStr("alice")),
      routes.Plan.updatePaymentCallback
    ).foreach(call => assertEquals(call.method, "GET", call.url))
    List(
      routes.Account.signout("session"),
      routes.Mod.emailConfirmApply,
      routes.Mod.emailConfirmApi,
      routes.TitleVerify.retry(title),
      routes.Report.currentCheatInquiry(UserStr("alice")),
      routes.Plan.updatePayment
    ).foreach(call => assertEquals(call.method, "POST", call.url))
    assertEquals(routes.Mod.emailConfirmApi.url, "/mod/email-confirm")
    assertEquals(routes.Mod.emailConfirmApply.url, "/mod/email-confirm/web")
    assertEquals(routes.Plan.updatePaymentCallback.url, "/patron/stripe/update-payment")
