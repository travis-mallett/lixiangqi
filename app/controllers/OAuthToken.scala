package controllers

import lila.app.{ *, given }
import lila.core.misc.oauth.AccessTokenId
import lila.oauth.OAuthTokenForm

final class OAuthToken(env: Env) extends LilaController(env):

  private val tokenApi = env.oAuth.tokenApi

  private val display = lila.oauth.TokenDisplay(env.memo.cacheApi)

  def index = Auth { ctx ?=> me ?=>
    for
      tokens <- tokenApi.listPersonal
      created = ctx.req.flash
        .get("createdToken")
        .flatMap(display.take)
        .filter(c => tokens.exists(_.id == c.token.id))
      page <- Ok.page(views.oAuth.token.index(tokens, created))
    yield page.hasPersonalData
  }

  private def target = routes.OAuthToken.create.url

  private def requireConfirmation(url: String) =
    Redirect(routes.ExternalAuth.reauthenticate(Some(url))).noCache.toFuccess

  def create = Auth { ctx ?=> me ?=>
    if !env.security.stepUp.confirmed(me.value, target) then requireConfirmation(ctx.req.uri)
    else
      val form = OAuthTokenForm.create.fill(
        OAuthTokenForm.Data(
          description = ~get("description"),
          scopes = (~ctx.req.queryString.get("scopes[]")).toList
        )
      )
      Ok.page(views.oAuth.token.create(form, me)).map(_.noCache)
  }

  def createApply = AuthBody { ctx ?=> me ?=>
    if !env.security.stepUp.confirmed(me.value, target) then requireConfirmation(target)
    else
      bindForm(OAuthTokenForm.create)(
        err => BadRequest.page(views.oAuth.token.create(err, me)).map(_.noCache),
        setup =>
          if !env.security.stepUp.take(me.value, target) then requireConfirmation(target)
          else
            for created <- tokenApi.create(setup, env.clas.filters.student(me))
            yield
              env.mailer.automaticEmail.personalTokenCreated(me.value).logFailure(lila.security.loggerAuth)
              Redirect(routes.OAuthToken.index)
                .flashing("success" -> "", "createdToken" -> display.remember(created))
                .noCache
      )
  }

  def delete(id: String) = Auth { _ ?=> me ?=>
    tokenApi
      .revokePersonal(AccessTokenId(id))
      .map: removed =>
        if removed then
          env.mailer.automaticEmail.personalTokenRemoved(me.value).logFailure(lila.security.loggerAuth)
        Redirect(routes.OAuthToken.index).flashSuccess
  }
