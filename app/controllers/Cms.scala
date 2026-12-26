package controllers

import play.api.mvc.*
import scalalib.model.Language

import lila.app.*
import lila.cms.CmsPage
import lila.core.id.{ CmsPageId, CmsPageKey }
import lila.common.HTTPRequest

final class Cms(env: Env) extends LilaController(env):

  def api = env.cms.api

  // crud

  def index = Secure(_.Pages): ctx ?=>
    for
      pages <- api.list
      renderedPage <- renderPage(views.cms.index(pages))
    yield Ok.rendered(renderedPage)

  def createForm(key: Option[CmsPageKey]) = Secure(_.Pages) { _ ?=> _ ?=>
    Ok.async(views.cms.create(env.cms.form.create, key))
  }

  def create = SecureBody(_.Pages) { _ ?=> me ?=>
    bindForm(env.cms.form.create)(
      err => BadRequest.async(views.cms.create(err, none)),
      data =>
        val page = data.create(me)
        api.create(page).inject(Redirect(routes.Cms.edit(page.id)).flashSuccess)
    )
  }

  def edit(id: CmsPageId) = Secure(_.Pages) { _ ?=> _ ?=>
    Found(api.withAlternatives(id)): pages =>
      Ok.async(views.cms.edit(env.cms.form.edit(pages.head), pages.head, pages.tail))
  }

  def update(id: CmsPageId) = SecureBody(_.Pages) { _ ?=> me ?=>
    Found(api.withAlternatives(id)): pages =>
      bindForm(env.cms.form.edit(pages.head))(
        err => BadRequest.async(views.cms.edit(err, pages.head, pages.tail)),
        data =>
          api
            .update(pages.head, data)
            .map: page =>
              Redirect(routes.Cms.edit(page.id)).flashSuccess
      )
  }

  def delete(id: CmsPageId) = Secure(_.Pages) { _ ?=> _ ?=>
    Found(api.get(id)): up =>
      api.delete(up.id).inject(Redirect(routes.Cms.index).flashSuccess)
  }

  // pages

  val help = menuPage(CmsPageKey("help"))
  val tos = menuPage(CmsPageKey("tos"))
  val privacy = menuPage(CmsPageKey("privacy"))
  val apiPage = lonePage(CmsPageKey("api"))

  def page(key: CmsPageKey, active: Option[String])(using Context) =
    negotiateCms(key): page =>
      active.fold(views.cms.lone(page)):
        views.site.page.withMenu(_, page)

  def lonePage(key: CmsPageKey) = Open:
    orCreateOrNotFound(key): page =>
      page.canonicalPath.filter(_ != req.path && req.path == s"/page/$key") match
        case Some(path) => MovedPermanently(path)
        case None =>
          pageHit
          Ok.async(views.cms.lone(page))

  def orCreateOrNotFound(key: CmsPageKey)(f: CmsPage.Render => Fu[Result])(using Context): Fu[Result] =
    negotiateCmsOption(key).getOrElse:
      for
        found <- env.cms.render(key)
        res <- found match
          case Some(page) => f(page)
          case None =>
            import lila.ui.Context.ctxMe // no idea why this is needed here
            if isGrantedOpt(_.Pages)
            then Ok.async(views.cms.create(env.cms.form.create, key.some))
            else notFound
      yield res

  def menuPage(key: CmsPageKey) = Open:
    pageHit
    if key.value == "friendly-sites" then Ok.page(views.site.page.friendlySites)
    else
      negotiateCms(key): page =>
        views.site.page.withMenu(key.value, page)

  def source = Open:
    pageHit
    negotiateCms(CmsPageKey("source")): page =>
      views.site.ui.source(page.title, views.cms.render(page), env.web.lilaVersion)

  def variantHome = Open(serveVariantHome)
  def variantHomeLang = LangPage(routes.Cms.variantHome)(serveVariantHome)

  private def serveVariantHome(using Context) =
    negotiate(
      ctx.userId
        .fold(fuccess(List.empty[lila.core.variantStats.Stats]))(env.user.variantStats.of)
        .flatMap(stats => Ok.page(views.site.variant.home(stats))),
      Ok(lila.web.StaticContent.variantsJson)
    )

  def variantIndexRedirect = Open:
    fuccess(MovedPermanently(routes.Cms.variantHome.url))

  def nativeVariant(board: String) = Open(serveNativeVariant(board))
  def nativeVariantLang(lang: Language, board: String) =
    LangPage(routes.Cms.nativeVariant(board))(serveNativeVariant(board))(lang)

  private def serveNativeVariant(board: String)(using Context) =
    val page = board match
      case "threeKingdoms" => Some(views.site.variant.threeKingdoms)
      case "minixiangqi" => Some(views.site.variant.miniXiangqi)
      case "janggi" => Some(views.site.variant.janggi)
      case "jungle" => Some(views.site.variant.jungle)
      case "manchu" => Some(views.site.variant.manchu)
      case "jieqi" => Some(views.site.variant.jieqi)
      case "banqi" => Some(views.site.variant.banqi)
      case _ => None
    page.fold(notFound)(p => Ok.page(p.hrefLangs(lila.ui.LangPath(routes.Cms.nativeVariant(board)))))

  import chess.variant.Variant
  def variant(key: Variant.LilaKey) = Open:
    (for
      variant <- Variant(key)
      perfKey <- PerfKey.byVariant(variant)
    yield negotiateCms(CmsPageKey(s"variant-${variant.key}")): page =>
      views.site.variant.show(page, variant, perfKey)) | notFound

  private def negotiateCms(
      key: CmsPageKey
  )(f: CmsPage.Render => Fu[lila.ui.Page])(using Context): Fu[Result] =
    negotiateCmsOption(key).getOrElse:
      FoundPage(env.cms.render(key))(f)

  private def negotiateCmsOption(key: CmsPageKey)(using Context): Option[Fu[Result]] =
    HTTPRequest.acceptsMarkdown.option:
      for page <- env.cms.api.getBestFor(key)
      yield page.fold(notFoundText()): p =>
        val result = Ok(s"# ${p.title}\n\n${p.markdown}").withHeaders(asMarkdown)
        if p.live then result
        else result.hasPersonalData.withHeaders("X-Robots-Tag" -> "noindex, nofollow")
