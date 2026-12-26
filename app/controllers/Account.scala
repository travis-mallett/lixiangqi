package controllers

import cats.mtl.Handle.*
import play.api.data.Form
import play.api.libs.json.*
import play.api.mvc.*
import views.account.pages

import lila.app.{ *, given }
import lila.common.HTTPRequest
import lila.core.id.SessionId
import lila.security.SecurityForm.{ Reopen, TwoFactor }
import lila.core.user.KidMode
import lila.security.IsPwned
import lila.security.AccountRecovery.Result as Recovery
import lila.user.TotpToken
import lila.core.security.ClearPassword
import lila.core.net.ValidReferrer

final class Account(
    env: Env,
    auth: Auth,
    apiC: => Api
) extends LilaController(env):

  private given (using Context): Option[ValidReferrer] = env.web.referrerRedirect.fromReq

  def profile = AuthOrScoped(_.Preference.Write) { _ ?=> me ?=>
    Ok.page:
      pages.profile(me, env.user.forms.profileOf(me), env.user.forms.tiantianRanks)
  }

  def uploadPicture = AuthOrScopedBodyWithParser(
    parse.byteString(lila.memo.Attachment.pictureMaxBytes.toLong)
  )(_.Preference.Write) { ctx ?=> me ?=>
    limit.imageUpload(rateLimited):
      if !me.allowsProfilePicture then fuccess(Forbidden)
      else
        env.memo.attachments
          .stagePicture(me.userId, ctx.body.body.toArray) { (tx, id) =>
            new lila.user.UserRepo(tx.collection(env.user.repo.coll.name))
              .requestPicture(me.userId, id)
              .inject(id)
          }
          .map(id => Accepted(Json.obj("id" -> id)))
          .recover { case lila.core.security.SubmissionRejected(code) =>
            UnprocessableEntity(jsonError(code))
          }
  }

  def pictureStatus(id: String) = AuthOrScoped(_.Preference.Write) { _ ?=> me ?=>
    env.memo.attachments
      .owned(id, me, s"profile/${me.userId}")
      .map: item =>
        item
          .fold(NotFound)(i =>
            Ok(Json.obj("state" -> (if i.state == "restricted" then "blocked" else i.state)))
          )
          .withHeaders(CACHE_CONTROL -> "no-store")
  }

  def picture(id: String) = Anon:
    env.memo.attachments
      .get(id)
      .flatMap:
        case Some(i)
            if i.audience == s"profile/${i.owner}" && i.parent.contains(
              i.owner.value
            ) && i.state == "ready" && i.mime.contains("image/webp") =>
          env.user.repo
            .byId(i.owner)
            .flatMap:
              case Some(u) if u.allowsProfilePicture && u.picture.contains(id) =>
                env.memo.attachments
                  .approvedBytes(i)
                  .map(
                    _.fold(NotFound)(b =>
                      Ok(b)
                        .as("image/webp")
                        .withHeaders(
                          CACHE_CONTROL -> "public, max-age=300",
                          "X-Content-Type-Options" -> "nosniff"
                        )
                    )
                  )
              case _ => fuccess(NotFound)
        case _ => fuccess(NotFound)

  def username = Auth { _ ?=> me ?=>
    Ok.page:
      pages.username(me, env.user.forms.usernameOf(me))
  }

  def profileApply = AuthOrScopedBody(_.Web.Mobile, _.Preference.Write) { _ ?=> me ?=>
    bindForm(env.user.forms.profile)(
      err =>
        negotiate(
          BadRequest.page(pages.profile(me, err, env.user.forms.tiantianRanks)),
          jsonFormError(err)
        ),
      profile =>
        for
          _ <- profile.bio
            .exists(env.security.spam.detect)
            .option("profile.bio" -> ~profile.bio)
            .orElse:
              profile.links.exists(env.security.spam.detect).option("profile.links" -> ~profile.links)
            .so: (resource, text) =>
              env.report.api.autoCommFlag(lila.report.Suspect(me).id, resource, text)
          _ <- env.user.repo.setProfile(me, profile)
          flairForm = env.user.forms.flair(asMod = isGranted(_.LichessTeam))
          _ <- bindForm(flairForm)(_ => funit, env.user.repo.setFlair(me, _))
        yield
          env.user.lightUserApi.invalidate(me)
          if ctx.isOAuth then Ok(Json.obj("ok" -> true))
          else Redirect(routes.User.show(me.username)).flashSuccess
    )
  }

  def usernameApply = AuthBody { _ ?=> me ?=>
    FormFuResult(env.user.forms.username(me))(err => renderPage(pages.username(me, err))): username =>
      env.user.repo
        .setUsernameCased(me, username)
        .inject(Redirect(routes.User.show(me.username)).flashSuccess)
        .recover: e =>
          Redirect(routes.Account.username).flashFailure(e.getMessage)
  }

  def info = Auth { ctx ?=> me ?=>
    if !HTTPRequest.isLichobile(req)
    then notFoundJson()
    else
      negotiateJson:
        for
          povs <- env.round.proxyRepo.urgentGames(me)
          nbChallenges <- env.challenge.api.countInFor.get(me)
          playban <- env.playban.api.currentBan(me)
        yield Ok:
          env.user.jsonView
            .full(me, none, withProfile = false) ++ Json
            .obj(
              "prefs" -> lila.pref.toJson(ctx.pref, lichobileCompat = true),
              "nowPlaying" -> JsArray(povs.value.take(50).map(env.api.lobbyApi.nowPlaying)),
              "nbChallenges" -> nbChallenges,
              "online" -> true
            )
            .add("kid" -> ctx.kid)
            .add("troll" -> me.marks.troll)
            .add("playban" -> playban)
            .add("announce" -> env.web.lichobileAnnounceApi.get)
        .headerCacheSeconds(15)
  }

  def nowPlaying = AuthOrScoped(_.Mobile.Play) { _ ?=> me ?=>
    negotiateJson(env.api.lobbyApi.allPlaying(me.userId).map(json => Ok(json).noCache))
  }

  val apiMe = Scoped() { ctx ?=> me ?=>
    def limited = rateLimited:
      "Please don't poll this endpoint. Stream https://lixiangqi.com/api#tag/board/GET/api/stream/event instead."
    val wikiGranted = getBool("wiki") && isGranted(_.LichessTeam) && ctx.scopes.has(_.Web.Mod)
    if getBool("wiki") && !wikiGranted then Unauthorized(jsonError("Wiki access not granted"))
    else
      limit.apiMe(me, limited):
        env.api.userApi
          .extended(
            me.value,
            lila.api.UserApi.Opts(
              withTrophies = false,
              withCanChallenge = false,
              withRelation = false,
              withPlayban = getBool("playban"),
              forWiki = wikiGranted
            )
          )
          .dmap { JsonOk(_) }
  }

  def apiNowPlaying = Scoped()(doNowPlaying)

  private def doNowPlaying(using ctx: Context)(using me: Me) =
    for
      all <- env.round.proxyRepo.urgentGames(me)
      kingdoms <- env.threeKingdoms.repo.activeFor(me.userId)
      selected = all.value.take((getInt("nb") | 9).atMost(50))
      povs = selected.map(env.api.lobbyApi.nowPlaying)
    yield Ok:
      Json.obj(
        "nowPlaying" -> JsArray(povs),
        "kingdomsPlaying" -> kingdoms.map(env.threeKingdoms.json.preview(_, me.userId)),
        "nbNowPlaying" -> (all.value.size + kingdoms.size),
        "nbMyTurn" -> (all.value.count(_.isMyTurn) + kingdoms.count(g =>
          g.playerOf(me.userId).contains(g.position.turn)
        ))
      )

  def dasher = Auth { _ ?=> me ?=>
    negotiateJson:
      env.pref.api
        .get(me)
        .map: prefs =>
          Ok:
            lila.common.Json.lightUser.write(me.light) ++ Json.obj(
              "coach" -> isGranted(_.Coach),
              "prefs" -> lila.pref.toJson(prefs, lichobileCompat = false)
            )
  }

  def passwd = Auth { ctx ?=> me ?=>
    if !env.security.stepUp.confirmed(me.value, routes.Account.passwd.url) then
      Redirect(routes.ExternalAuth.reauthenticate(Some(routes.Account.passwd.url))).toFuccess
    else
      env.security.externalIdentities
        .hasPassword(me.userId)
        .flatMap: hasPassword =>
          Ok.page(pages.password(env.security.forms.passwdResetForMe, hasPassword))
  }

  def passwdApply = AuthBody { ctx ?=> me ?=>
    if !env.security.stepUp.confirmed(me.value, routes.Account.passwd.url) then
      Redirect(routes.ExternalAuth.reauthenticate(Some(routes.Account.passwd.url))).toFuccess
    else
      auth.HasherRateLimit:
        env.security.externalIdentities
          .hasPassword(me.userId)
          .flatMap: hasPassword =>
            FormFuResult(env.security.forms.passwdResetForMe)(err =>
              renderPage(pages.password(err, hasPassword))
            ): data =>
              if !env.security.stepUp.take(me.value, routes.Account.passwd.url) then
                Redirect(routes.ExternalAuth.reauthenticate(Some(routes.Account.passwd.url))).toFuccess
              else
                val newPass = ClearPassword(data.newPasswd1)
                for
                  _ <- env.security.authenticator.setPassword(me, newPass)
                  _ = env.mailer.automaticEmail.passwordChanged(me.value).logFailure(lila.security.loggerAuth)
                  _ <- env.mod.logApi.setPassword
                  _ <- env.oAuth.tokenApi.revokeOtherMobileGrants(me.userId, None)
                  pwned <- env.security.pwned.isPwned(newPass)
                  res <- refreshSessionId(Redirect(routes.ExternalAuth.index).flashSuccess, pwned)
                yield res
  }

  private def refreshSessionId(result: Result, pwned: IsPwned, preserveMobilePush: Boolean = false)(using
      ctx: Context,
      me: Me
  ): Fu[Result] = for
    _ <- env.security.store.closeAllSessionsOf(me)
    _ <- env.push.browserSub.unsubscribeByUser(me)
    _ <- (!preserveMobilePush).so(env.push.unregisterDevices(me))
    sessionId <- env.security.api.saveAuthentication(me, ctx.mobileApiVersion, pwned)
  yield result.withCookies(env.security.lilaCookie.session(env.security.api.sessionIdKey, sessionId.value))

  private def webAccount(using Me, Context) = env.security.forms.webAccount

  // A passwordless account has already completed the provider's confirmation and
  // any required second factor. Password forms verify that factor here instead.
  private def protectedAction[A](form: Form[A], passwordless: Boolean, requireCode: Boolean = true)(
      invalid: Form[A] => Fu[Result]
  )(run: A => Fu[Result])(using ctx: BodyContext[?], me: Me): Fu[Result] =
    bindForm(form)(
      invalid,
      data =>
        if passwordless || !requireCode then run(data)
        else
          totp
            .verifyIfEnabled(me.value, auth.submittedCode)
            .flatMap:
              if _ then run(data)
              else invalid(form.withError("token", "invalidAuthenticationCode"))
    )

  def email = Auth { _ ?=> me ?=>
    if getBool("check")
    then Ok.page(renderCheckYourEmail).map(_.hasPersonalData)
    else
      for
        account <- webAccount
        previous <- env.user.repo.email(me)
        managed <- env.clas.api.student.isManaged(me)
        res <- Ok.page(pages.email(account.changeEmail(previous), managed, account.passwordless))
      yield res.hasPersonalData
  }

  def apiEmail = Scoped(_.Email.Read) { _ ?=> me ?=>
    Found(env.user.repo.email(me)): email =>
      JsonOk(Json.obj("email" -> email.value))
  }

  def renderCheckYourEmail(using Context, Option[ValidReferrer]) =
    views.auth.checkYourEmail(lila.security.EmailConfirm.cookie.get(ctx.req).map(_.email))

  def emailApply = AuthBody { ctx ?=> me ?=>
    auth.HasherRateLimit:
      for
        _ <- env.security.forms.preloadEmailDns()
        account <- webAccount
        previous <- env.user.repo.email(me)
        managed <- env.clas.api.student.isManaged(me)
        res <- protectedAction(account.changeEmail(previous), account.passwordless)(err =>
          BadRequest.page(pages.email(err, managed, account.passwordless))
        ): data =>
          val newUserEmail = lila.security.EmailConfirm.UserEmail(me.username, data.email)
          auth.EmailConfirmRateLimit(newUserEmail, ctx.req, rateLimited):
            env.security.emailChange
              .send(me, newUserEmail.email)
              .inject(Redirect(routes.Account.email).flashSuccess:
                lila.core.i18n.I18nKey.site.checkYourEmail.txt())
      yield res
  }

  def emailConfirm(token: String) = Open:
    confirmEmailChange(token, None)

  def emailConfirmPost(token: String) = OpenBody:
    confirmEmailChange(token, Some(auth.submittedCode))

  private def confirmEmailChange(token: String, code: Option[TotpToken])(using Context): Fu[Result] =
    env.security.emailChange
      .confirm(token, code)
      .flatMap:
        case Recovery.Expired => notFound
        case Recovery.Challenge(invalid) =>
          auth.accountCodePage(
            lila.core.i18n.I18nKey.site.changeEmail.txt(),
            routes.Account.emailConfirmPost(token),
            invalid
          )
        case Recovery.Confirmed((me, prevEmail, newEmail)) =>
          given Me = me
          prevEmail.foreach: previous =>
            env.mailer.automaticEmail.emailChanged(me.value, previous).logFailure(lila.security.loggerAuth)
          for
            _ <- prevEmail.exists(_.isNoReply).so(env.clas.api.student.release(me))
            _ <- env.mod.logApi.setEmail(me.userId, prevEmail, newEmail)
            res <- auth.authenticateUser(
              me,
              pwned = IsPwned.No,
              remember = true,
              result =
                if prevEmail.exists(_.isNoReply)
                then Redirect(routes.User.show(me.username)).flashSuccess.some
                else Redirect(routes.Account.email).flashSuccess.some
            )
          yield res

  def emailConfirmHelp = OpenBody:
    import lila.security.EmailConfirm.Help.*
    ctx.me match
      case Some(me) =>
        Redirect(routes.User.show(me.username))
      case None if get("username").isEmpty =>
        Ok.page(views.account.security.emailConfirmHelp(helpForm, none))
      case None =>
        bindForm(helpForm)(
          err => BadRequest.page(views.account.security.emailConfirmHelp(err, none)),
          username =>
            getStatus(env.user.api, env.user.repo, username).flatMap: status =>
              Ok.page(views.account.security.emailConfirmHelp(helpForm.fill(username), status.some))
        )

  private def totp = env.security.totp

  private def setupPage(form: Form[TwoFactor], secret: String, passwordless: Boolean)(using Context, Me) =
    views.account.twoFactor.setup(form.copy(data = Map("secret" -> secret)), passwordless)

  def twoFactor = Auth { ctx ?=> me ?=>
    if me.totpSecret.isDefined then
      webAccount.flatMap: account =>
        Ok.page(views.account.twoFactor.disable(account.disableTwoFactor, account.passwordless))
    else
      ctx.req.session.get(env.security.api.sessionIdKey) match
        case None => Forbidden.toFuccess
        case Some(binding) =>
          webAccount.flatMap: account =>
            Ok.page(setupPage(account.setupTwoFactor, totp.issue(me.userId, binding), account.passwordless))
              .map(_.noCache)
  }

  def setupTwoFactor = AuthBody { ctx ?=> me ?=>
    auth.HasherRateLimit:
      ctx.req.session.get(env.security.api.sessionIdKey) match
        case None => Forbidden.toFuccess
        case Some(binding) =>
          webAccount.flatMap: account =>
            val form = account.setupTwoFactor
            def invalid(err: Form[TwoFactor]) =
              val secret = totp.pending(me.userId, binding).getOrElse(totp.issue(me.userId, binding))
              BadRequest.page(setupPage(err, secret, account.passwordless)).map(_.noCache)
            bindForm(form)(
              invalid,
              data =>
                totp
                  .setup(me.userId, binding, data)
                  .flatMap:
                    case None => invalid(form.withGlobalError("invalidAuthenticationCode"))
                    case Some(codes) =>
                      for
                        _ <- env.oAuth.tokenApi.revokeOtherMobileGrants(me.userId, None)
                        page <- Ok.page(views.account.twoFactor.recovery(codes))
                        res <- refreshSessionId(page.noCache, pwned = IsPwned.No)
                      yield res
            )
  }

  def regenerateRecoveryCodes = AuthBody { ctx ?=> me ?=>
    auth.HasherRateLimit:
      webAccount.flatMap: account =>
        val form = account.disableTwoFactor
        FormFuResult(form)(err => renderPage(views.account.twoFactor.disable(err, account.passwordless))):
          (_, token) =>
            totp
              .regenerate(me.value, token)
              .flatMap:
                case Some(codes) => Ok.page(views.account.twoFactor.recovery(codes)).map(_.noCache)
                case None =>
                  BadRequest.page(
                    views.account.twoFactor
                      .disable(form.withError("token", "invalidAuthenticationCode"), account.passwordless)
                  )
  }

  def disableTwoFactor = AuthBody { ctx ?=> me ?=>
    auth.HasherRateLimit:
      webAccount.flatMap: account =>
        val form = account.disableTwoFactor
        FormFuResult(form)(err => renderPage(views.account.twoFactor.disable(err, account.passwordless))):
          (_, token) =>
            totp
              .disable(me.value, token)
              .flatMap:
                case false =>
                  BadRequest.page(
                    views.account.twoFactor
                      .disable(form.withError("token", "invalidAuthenticationCode"), account.passwordless)
                  )
                case true =>
                  refreshSessionId(
                    Redirect(routes.Account.twoFactor).flashSuccess,
                    IsPwned.No,
                    preserveMobilePush = true
                  )
  }

  def close = Auth { _ ?=> me ?=>
    for
      managed <- env.clas.api.student.isManaged(me)
      account <- webAccount
      res <- Ok.page(pages.close(account.closeAccount, managed, account.passwordless))
    yield res
  }

  def closeConfirm = AuthBody { ctx ?=> me ?=>
    NotManaged:
      auth.HasherRateLimit:
        webAccount.flatMap: account =>
          protectedAction(account.closeAccount, account.passwordless)(err =>
            BadRequest.page(pages.close(err, managed = false, account.passwordless))
          ): (_, forever) =>
            for _ <- env.api.accountTermination.disable(me.value, forever = forever)
            yield Redirect(routes.Lobby.home).withCookies(env.security.lilaCookie.newSession)
  }

  def delete = Auth { _ ?=> me ?=>
    for
      managed <- env.clas.api.student.isManaged(me)
      account <- webAccount
      res <- Ok.page(pages.delete(account.deleteAccount, managed, account.passwordless))
    yield res
  }

  def deleteConfirm = AuthBody { ctx ?=> me ?=>
    NotManaged:
      auth.HasherRateLimit:
        webAccount.flatMap: account =>
          protectedAction(account.deleteAccount, account.passwordless)(err =>
            BadRequest.page(pages.delete(err, managed = false, account.passwordless))
          ): _ =>
            for _ <- env.api.accountTermination.scheduleDelete(me.value)
            yield Redirect(routes.Account.deleteDone).withCookies(env.security.lilaCookie.newSession)
  }

  def deleteDone = Open { ctx ?=>
    if ctx.isAuth then Redirect(routes.Lobby.home)
    else FoundPage(env.cms.renderKey("delete-done"))(views.cms.lone)
  }

  def kid = Auth { _ ?=> me ?=>
    for
      managed <- env.clas.api.student.isManaged(me)
      account <- webAccount
      content <- env.cms.renderKey("kid-mode")
      page <- Ok.page(pages.kid(me, account.toggleKid, managed, content.map(_.html), account.passwordless))
    yield page
  }
  def apiKid = Scoped(_.Preference.Read) { _ ?=> me ?=>
    JsonOk(Json.obj("kid" -> me.kid.yes))
  }

  def kidPost = AuthBody { ctx ?=> me ?=>
    NotManaged:
      auth.HasherRateLimit:
        webAccount.flatMap: account =>
          val next = getBoolAs[KidMode]("v")
          protectedAction(account.toggleKid, account.passwordless, requireCode = !next.yes)(err =>
            negotiate(
              for
                content <- env.cms.renderKey("kid-mode")
                page <- BadRequest.page(
                  pages.kid(me, err, managed = false, content.map(_.html), account.passwordless)
                )
              yield page,
              BadRequest(errorsAsJson(err))
            )
          ): _ =>
            for
              _ <- env.user.api.setKid(me, next)
              res <- negotiate(Redirect(routes.Account.kid).flashSuccess, jsonOkResult)
            yield res
  }

  def apiKidEnable = Scoped(_.Kid.Enable) { _ ?=> me ?=>
    env.user.api.setKid(me, KidMode.Yes).inject(JsonOk(Json.obj("kid" -> true)))
  }

  def apiKidsAvatar = Scoped(_.Kid.Enable) { _ ?=> me ?=>
    if !me.kid.yes then fuccess(Forbidden(jsonError("kid_mode_required")))
    else env.puzzle.kidsAvatar.get(me.userId).map(JsonOk(_))
  }

  def apiKidsAvatarEquip = ScopedBody(parse.json(maxLength = 4096))(Seq(_.Kid.Enable)) { ctx ?=> me ?=>
    if !me.kid.yes then fuccess(Forbidden(jsonError("kid_mode_required")))
    else
      val body = ctx.body.body
      ((body \ "revision").asOpt[Long], (body \ "appearance").asOpt[Map[String, String]]) match
        case (Some(revision), Some(appearance)) =>
          env.puzzle.kidsAvatar.equip(me.userId, revision, appearance).map {
            case Right(state) => JsonOk(state)
            case Left(error) => Conflict(jsonError(error))
          }
        case _ => fuccess(BadRequest(jsonError("invalid_request")))
  }

  def apiKidsAvatarPurchase = ScopedBody(parse.json(maxLength = 1024))(Seq(_.Kid.Enable)) { ctx ?=> me ?=>
    if !me.kid.yes then fuccess(Forbidden(jsonError("kid_mode_required")))
    else
      val body = ctx.body.body
      (
        (body \ "itemId").asOpt[String],
        (body \ "requestId").asOpt[String],
        (body \ "catalogVersion").asOpt[Int]
      ) match
        case (Some(item), Some(request), Some(version)) =>
          env.puzzle.kidsAvatar.purchase(me.userId, item, request, version).map {
            case Right(state) => JsonOk(state)
            case Left(error) => Conflict(jsonError(error))
          }
        case _ => fuccess(BadRequest(jsonError("invalid_request")))
  }

  def security = Auth { _ ?=> me ?=>
    for
      _ <- env.security.api.dedup(me, req)
      sessions <- env.security.api.locatedOpenSessions(me, 50)
      clients <- env.oAuth.tokenApi.listClients(50)
      personalAccessTokens <- env.oAuth.tokenApi.countPersonal
      currentSessionId = env.security.api.reqSessionId(req)
      page <- Ok.async:
        views.account.security(me, sessions, currentSessionId, clients, personalAccessTokens)
    yield page.hasPersonalData
  }

  def signout(sessionId: String) = Auth { _ ?=> me ?=>
    if sessionId == "all"
    then refreshSessionId(Redirect(routes.Account.security).flashSuccess, pwned = IsPwned.No)
    else
      for
        _ <- env.security.store.closeUserAndSessionId(me, SessionId(sessionId))
        _ <- env.push.browserSub.unsubscribeByUserAndSession(me.userId, SessionId(sessionId))
      yield NoContent
  }

  private def renderReopen(form: Option[Form[Reopen]], msg: Option[String])(using Context) =
    pages.reopen.form(form | env.security.forms.reopen, msg)

  def reopen = Open:
    auth.RedirectToProfileIfLoggedIn:
      Ok.async(renderReopen(none, none))

  def reopenApply = OpenBody:
    env.security.turnstile.verify().flatMap {
      if _ then
        env.security.forms.reopen
          .bindFromRequest()
          .fold(
            err => BadRequest.async(renderReopen(err.some, none)),
            data =>
              allow:
                env.security.reopen
                  .prepare(data.username, data.email, env.mod.logApi.closedByMod)
                  .flatMap: user =>
                    env.security.loginToken.rateLimit[Result](user, data.email, ctx.req, rateLimited):
                      lila.mon.user.auth.reopenRequest("success").increment()
                      env.security.reopen
                        .send(user, data.email)
                        .inject(Redirect(routes.Account.reopenSent))
              .rescue: (code, msg) =>
                lila.mon.user.auth.reopenRequest(code).increment()
                BadRequest.async(renderReopen(none, msg.some))
          )
      else BadRequest.async(renderReopen(none, none))
    }

  def reopenSent = Open:
    Ok.page(pages.reopen.sent)

  def reopenLogin(token: String) = Open:
    confirmReopen(token, None)

  def reopenLoginPost(token: String) = OpenBody:
    confirmReopen(token, Some(auth.submittedCode))

  private def confirmReopen(token: String, code: Option[TotpToken])(using Context): Fu[Result] =
    env.security.reopen
      .confirm(token, code)
      .flatMap:
        case Recovery.Expired =>
          lila.mon.user.auth.reopenConfirm("token_fail").increment()
          notFound
        case Recovery.Challenge(invalid) =>
          auth.accountCodePage(
            lila.core.i18n.I18nKey.site.reopenYourAccount.txt(),
            routes.Account.reopenLoginPost(token),
            invalid
          )
        case Recovery.Confirmed(user) =>
          for
            _ <- env.mod.logApi.selfReopenAccount(user.id)
            _ <- env.report.api.reopenReports(lila.report.Suspect(user))
            result <- auth.authenticateUser(user, remember = true, pwned = IsPwned.No)
            _ = lila.mon.user.auth.reopenConfirm("success").increment()
          yield result

  def data = Auth { _ ?=> me ?=>
    meOrFetch(getUserStr("user"))
      .map:
        _.filter(u => ctx.is(u) || isGrantedOpt(_.Impersonate))
      .orNotFound: user =>
        if getBool("text") then
          apiC.GlobalConcurrencyLimitUser(me)(env.api.personalDataExport(user)): source =>
            Ok.chunked(source.map(_ + "\n")).asAttachmentStream(s"lichess_${user.username}.txt")
        else Ok.page(pages.data(user))
  }
