package controllers
import lila.app.{ *, given }
import lila.core.id.{ CmsPageKey, TitleRequestId }
import lila.title.TitleRequest

final class TitleVerify(env: Env, cmsC: => Cms, reportC: => report.Report, userC: => User, modC: => Mod)(using
    org.apache.pekko.stream.Materializer
) extends LilaController(env):

  import env.title.api
  import views.title.ui

  private def inSiteMenu(title: String = "Your title verification")(using Context) =
    views.site.ui.SitePage(title, "title", "page box box-pad force-ltr").css("bits.titleRequest")

  def index = Auth { _ ?=> me ?=>
    cmsC.orCreateOrNotFound(CmsPageKey("title-verify-index")): page =>
      api.getCurrent.flatMap:
        case Some(req) => Redirect(routes.TitleVerify.show(req.id))
        case None => Ok.async(ui.index(inSiteMenu(page.title), views.cms.pageContent(page)))
  }

  def form = Auth { _ ?=> _ ?=>
    Ok.async(ui.create(inSiteMenu(), env.title.form.create))
  }

  def create = AuthBody { _ ?=> _ ?=>
    bindForm(env.title.form.create)(
      err => BadRequest.async(ui.create(inSiteMenu(), err)),
      data =>
        api
          .create(data)
          .map: req =>
            Redirect(routes.TitleVerify.show(req.id))
    )
  }

  def show(id: TitleRequestId) = Auth { _ ?=> me ?=>
    Found(api.getForMe(id)): req =>
      if req.userId.is(me)
      then Ok.async(ui.edit(inSiteMenu(), env.title.form.edit(req.data), req))
      else
        for
          data <- getModData(req)
          similar <- api.findSimilar(req)
          page <- renderPage(views.title.mod.show(req, similar, data))
        yield Ok.rendered(page)
  }

  private def getModData(req: TitleRequest)(using Context)(using me: Me) =
    for
      user <- env.user.api.byId(req.userId).orFail(s"User ${req.userId} not found")
      users <- env.security.userLogins(user, 100)
      logins <- userC.loginsTableData(user, users, 100)
      directory <- req.data.playerId.so(env.playerDirectory.playerApi.fetch)
    yield views.title.mod.ModData(
      mod = me,
      user = user,
      directory = directory,
      logins = logins,
      renderIp = env.mod.ipRender.apply
    )

  def retry(id: TitleRequestId) = AuthBody { _ ?=> _ ?=>
    Found(api.getOwnedBy(id)): req =>
      api.tryAgain(req).inject(Redirect(routes.TitleVerify.show(id)))
  }

  def update(id: TitleRequestId) = AuthBody { _ ?=> me ?=>
    Found(api.getOwnedBy(id)): req =>
      bindForm(env.title.form.create)(
        err => BadRequest.async(ui.edit(inSiteMenu(), err, req)),
        data =>
          api
            .update(req, data)
            .map: req =>
              val redir = Redirect(routes.TitleVerify.show(req.id))
              if req.status == TitleRequest.Status.building then redir
              else redir.flashSuccess
      )
  }

  def cancel(id: TitleRequestId) = Auth { _ ?=> me ?=>
    Found(api.getOwnedBy(id)): req =>
      api
        .delete(req)
        .inject:
          Redirect(routes.TitleVerify.index).flashSuccess
  }

  def image(id: TitleRequestId, tag: String) = AuthBody(lila.web.HashedMultiPart(parse)) { ctx ?=> me ?=>
    Found(api.getOwnedBy(id)): req =>
      TitleRequest.Tag.parse(tag) match
        case None => NotFound
        case Some(kind) =>
          ctx.body.body.file("image") match
            case Some(file) =>
              limit.imageUpload(rateLimited):
                file.ref.source
                  .runFold(org.apache.pekko.util.ByteString.empty)(_ ++ _)
                  .flatMap(bytes => api.image.upload(req.id, kind, bytes.toArray))
                  .inject(Ok)
                  .recover { case lila.core.lilaism.LilaInvalid(message) => BadRequest(message) }
            case None => api.image.delete(req.id, kind).inject(Ok)
  }

  def document(id: TitleRequestId, tag: String) = Auth { _ ?=> _ ?=>
    TitleRequest.Tag.parse(tag) match
      case None => NotFound
      case Some(kind) =>
        Found(api.image.read(id, kind)): bytes =>
          Ok(bytes)
            .as("image/jpeg")
            .withHeaders(
              "Cache-Control" -> "private, no-store",
              "X-Content-Type-Options" -> "nosniff",
              "Content-Security-Policy" -> "sandbox"
            )
  }

  def queue = Secure(_.TitleRequest) { ctx ?=> me ?=>
    for
      reqs <- api.queue(30)
      (scores, pending) <- reportC.getScores
      page <- renderPage(views.title.mod.queue(reqs, scores, pending))
    yield Ok.rendered(page)
  }

  def process(id: TitleRequestId) = SecureBody(_.TitleRequest) { ctx ?=> me ?=>
    Found(api.getForMe(id)): req =>
      bindForm(env.title.form.process)(
        err => Redirect(routes.TitleVerify.show(req.id)).flashFailure(localizedFormDetails(err)),
        data =>
          for
            req <- api.process(req, data)
            _ <- req.approved.so(onApproved(req))
            next <- api.queue(1).map(_.headOption)
          yield Redirect(next.fold(routes.TitleVerify.queue)(r => routes.TitleVerify.show(r.id))).flashSuccess
      )
  }

  private def onApproved(req: TitleRequest)(using Me) =
    for
      user <- env.user.api.byId(req.userId).orFail(s"User ${req.userId} not found")
      _ <- modC.doSetTitle(user.id, req.confirmedTitle.some)
      url = routeUrl(routes.TitleVerify.show(req.id))
      note =
        s"Title verified: ${req.confirmedTitle}. Public: ${if req.data.public then "Yes" else "No"}. $url"
      _ <- env.user.noteApi.write(user.id, note, modOnly = true, dox = false)
      _ <- req.data.public.so:
        env.user.repo.setRealName(user.id, req.data.realName)
      _ <- req.data.coach.so:
        env.user.repo.addPermission(user.id, lila.core.perm.Permission.Coach)
      _ <- req.data.coach.so:
        env.mailer.automaticEmail.onBecomeCoach(user)
    yield ()
