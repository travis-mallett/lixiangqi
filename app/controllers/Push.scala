package controllers

import lila.app.*
import lila.common.HTTPRequest
import lila.oauth.AccessToken

final class Push(env: Env) extends LilaController(env):

  def mobileRegister(platform: String, deviceId: String) = AuthOrScoped(_.Web.Mobile) { ctx ?=> me ?=>
    env.push.registerDevice(me, platform, deviceId).inject(NoContent)
  }

  def mobileUnregister = AuthOrScoped(_.Web.Mobile) { ctx ?=> me ?=>
    env.push.unregisterDevices(me).inject(NoContent)
  }

  def webSubscribe = AuthOrScopedBodyWithParser(parse.json)(_.Web.Mobile) { ctx ?=> me ?=>
    val currentSessionId =
      if ctx.isMobileOauth then HTTPRequest.bearer(ctx.req).map(AccessToken.idFromPresented)
      else env.security.api.reqSessionId(ctx.req)

    currentSessionId match
      case Some(currentSessionId) =>
        val api = if ctx.isMobileOauth then env.push.unifiedSub else env.push.browserSub
        api
          .subscribe(me, ctx.body.body, currentSessionId)
          .map: accepted =>
            if accepted then NoContent else BadRequest("Invalid web push subscription")
      case None => BadRequest("Session ID is missing")
  }
