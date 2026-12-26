package lila.oauth
package ui

import lila.core.LightUser
import lila.ui.*
import lila.ui.ScalatagsTemplate.{ *, given }
import lila.core.misc.AuthCustomUi

final class AuthorizeUi(helpers: Helpers)(
    lightUserFallback: UserId => LightUser,
    customLogo: AuthCustomUi => Frag
):
  import helpers.{ *, given }

  def apply(
      prompt: AuthorizationRequest.Prompt,
      signedClient: Option[OAuthSignedClient],
      switchLoginRoute: play.api.mvc.Call
  )(using ctx: Context, me: Me) =
    given customUi: Option[AuthCustomUi] = signedClient.flatMap(_.design)
    given Translate = oauthClientLanguage
    val otherUserRequested = prompt.userId.filterNot(me.is(_)).map(lightUserFallback)
    val cssClass = customUi.map(_.cssClass)
    val logo = customUi.map(customLogo) |
      lila.ui.bits.logo
    Page(
      signedClient.fold(trans.web.oauthAuthorization.txt())(c => trans.web.oauthAllowApp.txt(c.displayName))
    )
      .css("bits.oauth")
      .js(Esm("bits.oauth"))
      .flag(_.noHeader)
      .csp(_.withLegacyUnsafeInlineScripts.withOAuthRedirect):
        main(
          cls := s"oauth box box-pad force-ltr${cssClass.so(c => " oauth--" + c)}"
        )(
          div(cls := "oauth__top")(
            logo,
            signedClient match
              case Some(client) =>
                h2(trans.web.oauthAllowApp(span(cls := "oauth__client-name")(client.displayName)))
              case None => frag(h2(trans.web.oauthAllow.txt()), strong(code(prompt.redirectUri.origin)))
          ),
          prompt.redirectUri.insecure
            .option(flashMessage("warning")(trans.web.oauthDoesNotUseASecureConnection.txt())),
          postForm(
            id := "oauth-authorize",
            attr("data-success-message") := trans.web.oauthReturnToApp.txt(),
            action := s"${routes.OAuth.authorizeApply}?${ctx.req.rawQueryString}"
          )(
            p(cls := "oauth__access-text")(
              trans.web.oauthAccessAccount(strong(otherUserRequested.fold(me.username)(_.name)))
            ),
            if signedClient.isDefined then emptyFrag
            else if prompt.scopes.isEmpty then ul(li(trans.web.oauthOnlyPublicData.txt()))
            else
              ul(cls := "oauth__scopes"):
                prompt.scopes.value.map: scope =>
                  li(cls := List("danger" -> OAuthScope.dangerList.has(scope)))(scope.name())
            ,
            div(cls := "oauth__action")(
              otherUserRequested match
                case Some(otherUser) =>
                  a(cls := "button", href := switchLoginUrl(switchLoginRoute, otherUser.name.some))(
                    trans.web.oauthLogInAs.txt(otherUser.name)
                  )
                case None =>
                  val danger = prompt.isDanger && signedClient.isEmpty
                  val autoClick = signedClient.isDefined &&
                    me.createdAt.isAfter(nowInstant.minusMinutes(15))
                  submitButton(
                    cls := List(
                      "button button-fat" -> true,
                      "button-green" -> !danger,
                      "button-red ok-cancel-confirm text" -> danger,
                      "disabled" -> signedClient.isEmpty,
                      "auto-click" -> autoClick
                    ),
                    dataIcon := danger.option(Icon.CautionTriangle),
                    signedClient.isEmpty.option(disabled),
                    title := trans.web.oauthClientAccessConfirmation
                      .txt(prompt.redirectUri.host | prompt.redirectUri.withoutQuery)
                  ):
                    signedClient.fold(trans.web.oauthAuthorize.txt()): c =>
                      trans.web.oauthSignInWithClient.txt(c.displayName)
            ),
            footer(prompt, signedClient, otherUserRequested, switchLoginRoute)(using ctx, summon[Translate])
          )
        )

  private def switchLoginUrl(route: play.api.mvc.Call, to: Option[UserName])(using ctx: Context) =
    addQueryParams(route.url, Map("switch" -> to.fold("1")(_.value), "referrer" -> ctx.req.uri))

  private def footer(
      prompt: AuthorizationRequest.Prompt,
      signedClient: Option[OAuthSignedClient],
      otherUserRequested: Option[LightUser],
      switchLoginRoute: play.api.mvc.Call
  )(using ctx: Context, t: Translate) =
    div(cls := "oauth__footer")(
      ctx.me.ifTrue(otherUserRequested.isEmpty).map { me =>
        p(
          trans.web.oauthNotYourAccount(
            me.username,
            a(href := switchLoginUrl(switchLoginRoute, none))(trans.site.signIn())
          )
        )
      },
      signedClient match
        case Some(client) =>
          p(
            trans.web
              .oauthNotUsingClient(client.displayName, a(href := prompt.cancelUrl)(trans.site.cancel.txt()))
          )
        case None =>
          prompt.trusted.not.option:
            p(cls := List("danger" -> prompt.isDanger))(trans.web.oauthThirdPartyNotice.txt())
    )

  private def oauthClientLanguage(using orig: Translate, custom: Option[AuthCustomUi]): Translate =
    custom.fold(orig): c =>
      orig.translator.to(c.lang)
