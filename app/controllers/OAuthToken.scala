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

  def create = Auth { ctx ?=> me ?=>
    val form = OAuthTokenForm.create.fill(
      OAuthTokenForm.Data(
        description = ~get("description"),
        scopes = (~ctx.req.queryString.get("scopes[]")).toList
      )
    )
    Ok.page(views.oAuth.token.create(form, me))
  }

  def createApply = AuthBody { ctx ?=> me ?=>
    bindForm(OAuthTokenForm.create)(
      err => BadRequest.page(views.oAuth.token.create(err, me)),
      setup =>
        for created <- tokenApi.create(setup, env.clas.filters.student(me))
        yield Redirect(routes.OAuthToken.index)
          .flashing("success" -> "", "createdToken" -> display.remember(created))
          .noCache
    )
  }

  def delete(id: String) = Auth { _ ?=> _ ?=>
    tokenApi.revokeById(AccessTokenId(id)).inject(Redirect(routes.OAuthToken.index).flashSuccess)
  }
