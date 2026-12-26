package controllers

import play.api.data.Form
import play.api.data.Forms.*
import play.api.libs.json.*
import play.api.mvc.*

import lila.app.*
import lila.common.Json.given
import lila.core.security.ClearPassword
import lila.core.user.KidMode
import lila.security.{ LoginCandidate, PasswordAndToken }
import lila.security.StepUpAuth.MobileAction

/** Native account controls reuse the website's validation, management rules, email delivery, identity linking
  * and termination services. No browser session is created from an access token.
  */
final class MobileAccount(env: Env, auth: => Auth) extends LilaController(env):
  private def identity = env.security.externalLogin
  private def proof = env.security.stepUp
  private def forms = env.security.forms.mobileAccount
  private def identities = env.security.externalIdentities
  private def error(status: Int, code: String) = Status(status)(Json.obj("error" -> code))
  private def done = JsonOk(Json.obj("ok" -> true)).toFuccess
  private def noStore(result: Fu[Result]) = result.map(_.withHeaders(CACHE_CONTROL -> "no-store"))
  private def invalid(form: Form[?]) = BadRequest(
    Json.obj("error" -> "validation_error", "fields" -> form.errors.groupMap(_.key)(rawFormMessage))
  ).toFuccess
  private def confirmed(action: MobileAction, spend: Boolean = false)(
      run: => Fu[Result]
  )(using Context, Me): Fu[Result] =
    if proof.mobile(summon[Me].value, action, spend) then noStore(run)
    else error(403, "confirmation_required").toFuccess

  private def methodChanged(linked: Boolean)(using me: Me): Result =
    env.mailer.automaticEmail.loginMethodChanged(me.value, linked).logFailure(lila.security.loggerAuth)
    JsonOk(Json.obj("ok" -> true))

  private def unmanaged(run: => Fu[Result])(using Me): Fu[Result] =
    env.user.repo
      .isManaged(summon[Me].userId)
      .flatMap:
        case true => error(403, "managed_account").toFuccess
        case false => run

  def state = Scoped(_.Mobile.Account) { ctx ?=> me ?=>
    noStore:
      for
        linked <- identities.list(me.userId)
        password <- identities.hasPassword(me.userId)
        managed <- env.user.repo.isManaged(me.userId)
        email <- env.user.repo.email(me)
      yield JsonOk(
        Json.obj(
          "username" -> me.username,
          "email" -> email.map(_.value),
          "password" -> password,
          "twoFactor" -> me.totpSecret.isDefined,
          "kid" -> me.kid.yes,
          "managed" -> managed,
          "confirmed" -> proof.mobileConfirmed(me.value),
          "providers" -> identity.providers.map(p =>
            Json.obj(
              "id" -> p.id,
              "name" -> p.linkedAccountName(linked),
              "linked" -> linked.exists(_.startsWith(s"${p.id}:")),
              "canUnlink" -> (password || linked.size > 1)
            )
          )
        )
      )
  }

  def confirm = ScopedBody(_.Mobile.Account) { ctx ?=> me ?=>
    noStore:
      auth.HasherRateLimit:
        bindForm(
          Form(tuple("password" -> nonEmptyText(maxLength = 999), "token" -> optional(text(maxLength = 32))))
        )(
          invalid,
          (password, token) =>
            env.security.api
              .reauthenticate(
                me.userId,
                PasswordAndToken(ClearPassword(password), token.map(lila.user.TotpToken.apply))
              )
              .map:
                case Some(LoginCandidate.Result.Success(user)) =>
                  proof.confirmMobile(user)
                  JsonOk(Json.obj("ok" -> true))
                case Some(
                      LoginCandidate.Result.MissingTotpToken | LoginCandidate.Result.InvalidTotpToken
                    ) =>
                  error(400, "invalid_totp")
                case _ => error(400, "invalid_credentials")
        )
  }

  def providerStart(provider: String) = ScopedBody(_.Mobile.Account) { ctx ?=> me ?=>
    noStore:
      val link = getBool("link")
      if identity.provider(provider).isEmpty then error(404, "provider_unavailable").toFuccess
      else if link && !proof.mobile(me.value, MobileAction.Link(provider)) then
        error(403, "confirmation_required").toFuccess
      else
        unmanaged:
          identities
            .list(me.userId)
            .flatMap: linked =>
              if !link && !linked.exists(_.startsWith(s"$provider:")) then
                error(400, "provider_not_linked").toFuccess
              else
                val id = identity.nativeBegin(me.userId, proof.mobileBinding.get, provider, link)
                JsonOk(
                  Json.obj("id" -> id, "url" -> s"${env.net.baseUrl.value}/auth/external/mobile/$id")
                ).toFuccess
  }

  def providerFinish(id: String) = ScopedBody(_.Mobile.Account) { ctx ?=> me ?=>
    noStore:
      auth.HasherRateLimit:
        bindForm(Form(single("token" -> optional(text(maxLength = 32)))))(
          invalid,
          token =>
            identity.nativeGet(id, me.userId, proof.mobileBinding.get) match
              case None => error(400, "verification_expired").toFuccess
              case Some(a) if a.identity.isEmpty => error(409, "verification_pending").toFuccess
              case Some(a) =>
                val external = a.identity.get
                env.security.api
                  .checkExternalLogin(me.value, token)
                  .flatMap:
                    case LoginCandidate.Result.Success(_) =>
                      if a.link then
                        confirmed(MobileAction.Link(a.provider), spend = true):
                          unmanaged:
                            if !identity.nativeTake(id, a) then error(400, "verification_expired").toFuccess
                            else
                              identities
                                .link(me.userId, external.key)
                                .map:
                                  case true => methodChanged(linked = true)
                                  case false => error(409, "provider_already_linked")
                      else
                        identities
                          .owner(external.key)
                          .map:
                            case Some(owner) if owner.id == me.userId && identity.nativeTake(id, a) =>
                              proof.confirmMobile(me.value)
                              JsonOk(Json.obj("ok" -> true))
                            case _ => error(400, "provider_mismatch")
                    case _ => error(400, "invalid_totp").toFuccess
        )
  }

  def unlink(provider: String) = ScopedBody(_.Mobile.Account) { ctx ?=> me ?=>
    confirmed(MobileAction.Unlink(provider), spend = true):
      unmanaged:
        identities
          .list(me.userId)
          .flatMap: linked =>
            linked
              .find(_.startsWith(s"$provider:"))
              .fold(error(404, "provider_not_linked").toFuccess): key =>
                identities
                  .unlink(me.userId, key)
                  .map:
                    case true => methodChanged(linked = false)
                    case false => error(400, "last_login_method")
  }

  def twoFactorSecret = Scoped(_.Mobile.Account) { ctx ?=> me ?=>
    confirmed(MobileAction.Enroll):
      if me.totpSecret.isDefined then error(409, "already_enabled").toFuccess
      else
        proof.mobileBinding match
          case None => error(403, "confirmation_required").toFuccess
          case Some(binding) =>
            JsonOk(Json.obj("secret" -> env.security.totp.issue(me.userId, binding))).toFuccess
  }

  private def endBrowserSessions(using Me): Funit = for
    _ <- env.security.store.closeAllSessionsOf(summon[Me])
    _ <- env.push.browserSub.unsubscribeByUser(summon[Me])
  yield ()

  private def endOtherSessions(using ctx: Context, me: Me): Funit =
    val bearer = lila.common.HTTPRequest.bearer(ctx.req)
    val keep = bearer.map(lila.oauth.AccessToken.idFromPresented)
    // Older inbox registrations hashed the entire signed presentation.
    val pushSessions = (keep.toList ++ bearer.map(lila.oauth.AccessToken.idFrom)).distinct
    for
      _ <- env.oAuth.tokenApi.revokeOtherMobileGrants(me.userId, keep)
      _ <- env.security.store.closeAllSessionsOf(me)
      _ <- env.push.browserSub.unsubscribeByUser(me)
      _ <- env.push.unregisterOtherDevices(me, pushSessions)
    yield ()

  def change(kind: String) = ScopedBody(_.Mobile.Account) { ctx ?=> me ?=>
    val action = if kind == "twofactor-enable" then MobileAction.Enroll else MobileAction.Change(kind)
    def changeOnce(run: => Fu[Result]) = confirmed(action, spend = true)(run)
    confirmed(action):
      auth.HasherRateLimit:
        kind match
          case "username" =>
            bindForm(env.user.forms.username(me))(
              invalid,
              name => changeOnce(env.user.repo.setUsernameCased(me, name).flatMap(_ => done))
            )
          case "password" =>
            unmanaged:
              bindForm(env.security.forms.passwdResetForMe)(
                invalid,
                data =>
                  changeOnce:
                    for
                      _ <- env.security.authenticator.setPassword(me, ClearPassword(data.newPasswd1))
                      _ = env.mailer.automaticEmail
                        .passwordChanged(me.value)
                        .logFailure(lila.security.loggerAuth)
                      _ <- env.mod.logApi.setPassword
                      _ <- endOtherSessions
                    yield JsonOk(Json.obj("ok" -> true))
              )
          case "email" =>
            unmanaged:
              for
                _ <- env.security.forms.preloadEmailDns()
                previous <- env.user.repo.email(me)
                form = forms.changeEmail(previous)
                result <- bindForm(form)(
                  invalid,
                  data =>
                    auth.EmailConfirmRateLimit(
                      lila.security.EmailConfirm.UserEmail(me.username, data.email),
                      ctx.req,
                      rateLimited
                    ):
                      changeOnce:
                        env.security.emailChange
                          .send(me, data.email)
                          .map(_ => JsonOk(Json.obj("ok" -> true, "checkEmail" -> true)))
                )
              yield result
          case "twofactor-enable" =>
            val form = forms.setupTwoFactor
            bindForm(form)(
              invalid,
              data =>
                changeOnce:
                  proof.mobileBinding match
                    case None => error(403, "confirmation_required").toFuccess
                    case Some(binding) =>
                      env.security.totp
                        .setup(me.userId, binding, data)
                        .flatMap:
                          case None => invalid(form.withGlobalError("invalidAuthenticationCode"))
                          case Some(codes) =>
                            endOtherSessions.inject(JsonOk(Json.obj("ok" -> true, "recoveryCodes" -> codes)))
            )
          case "twofactor-disable" =>
            val form = forms.disableTwoFactor
            bindForm(form)(
              invalid,
              (_, token) =>
                changeOnce:
                  env.security.totp
                    .disable(me.value, token)
                    .flatMap:
                      case true => endBrowserSessions.flatMap(_ => done)
                      case false => invalid(form.withError("token", "invalidAuthenticationCode"))
            )
          case "kid" =>
            unmanaged:
              bindForm(Form(single("enabled" -> play.api.data.Forms.boolean)))(
                invalid,
                enabled => changeOnce(env.user.api.setKid(me, KidMode(enabled)).flatMap(_ => done))
              )
          case "close" =>
            unmanaged:
              val form = forms.closeAccount
              bindForm(form)(
                invalid,
                (token, forever) =>
                  env.security.totp
                    .verifyIfEnabled(me.value, token)
                    .flatMap:
                      case true =>
                        changeOnce(
                          env.api.accountTermination.disable(me.value, forever = forever).flatMap(_ => done)
                        )
                      case false => invalid(form.withError("token", "invalidAuthenticationCode"))
              )
          case "delete" =>
            unmanaged:
              bindForm(forms.deleteAccount)(
                invalid,
                _ => changeOnce(env.api.accountTermination.scheduleDelete(me.value).flatMap(_ => done))
              )
          case _ => error(404, "unknown_action").toFuccess
  }

  def sessions = Scoped(_.Mobile.Account) { ctx ?=> me ?=>
    confirmed(MobileAction.Sessions):
      for
        sessions <- env.security.api.locatedOpenSessions(me, 50)
        clients <- env.oAuth.tokenApi.listClients(50)
        tokens <- env.oAuth.tokenApi.listPersonal
      yield JsonOk(
        Json.obj(
          "sessions" -> sessions.map(s =>
            Json.obj(
              "id" -> s.session.id.value,
              "ip" -> s.session.ip.value,
              "location" -> s.location.map(_.toString),
              "agent" -> s.session.ua.toString
            )
          ),
          "clients" -> clients.map(c =>
            Json.obj("origin" -> c.origin.value, "scopes" -> c.scopes.map(_.name.txt()))
          ),
          "tokens" -> tokens.map(t => Json.obj("id" -> t.id.value, "description" -> t.description)),
          "scopes" -> lila.oauth.OAuthScope.classified
            .flatMap(_._2)
            .filterNot(_ == lila.oauth.OAuthScope.Web.Mod)
            .distinct
            .map(s => Json.obj("key" -> s.key, "name" -> s.name.txt()))
        )
      )
  }

  def revoke(kind: String) = ScopedBody(_.Mobile.Account) { ctx ?=> me ?=>
    confirmed(MobileAction.Sessions, spend = true):
      bindForm(Form(single("id" -> nonEmptyText(maxLength = 512))))(
        invalid,
        id =>
          kind match
            case "session" if id == "all" =>
              (endBrowserSessions >> env.push.unregisterDevices(me)).flatMap(_ => done)
            case "session" =>
              val session = lila.core.id.SessionId(id)
              (env.security.store.closeUserAndSessionId(me, session) >> env.push.browserSub
                .unsubscribeByUserAndSession(me.userId, session)).flatMap(_ => done)
            case "client" =>
              env.oAuth.tokenApi.revokeByClientOrigin(lila.core.net.Origin(id)).flatMap(_ => done)
            case "token" =>
              env.oAuth.tokenApi
                .revokePersonal(lila.core.misc.oauth.AccessTokenId(id))
                .flatMap: removed =>
                  if removed then
                    env.mailer.automaticEmail
                      .personalTokenRemoved(me.value)
                      .logFailure(lila.security.loggerAuth)
                  done
            case _ => error(400, "unknown_action").toFuccess
      )
  }

  def createToken = ScopedBody(_.Mobile.Account) { ctx ?=> me ?=>
    confirmed(MobileAction.Sessions):
      bindForm(lila.oauth.OAuthTokenForm.create)(
        invalid,
        data =>
          confirmed(MobileAction.Sessions, spend = true):
            env.oAuth.tokenApi
              .create(data, env.clas.filters.student(me))
              .map: created =>
                env.mailer.automaticEmail.personalTokenCreated(me.value).logFailure(lila.security.loggerAuth)
                JsonOk(Json.obj("token" -> created.plain.value))
      )
  }
