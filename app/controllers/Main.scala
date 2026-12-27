package controllers
import play.api.libs.json.*
import play.api.mvc.*

import lila.app.{ *, given }
import lila.common.Json.given
import lila.core.id.{ GameFullId, ImageId }
import lila.web.{ PublicSitemap, StaticContent, WebForms }
import lila.web.PublicSitemap.Section
import scalalib.model.Language

final class Main(env: Env, assetsC: ExternalAssets) extends LilaController(env):

  def toggleBlindMode = OpenBody:
    bindForm(WebForms.blind)(
      _ => BadRequest,
      (enable, redirect) =>
        Redirect(env.web.referrerRedirect.safePathOr(redirect, routes.Lobby.home)).withCookies:
          lila.web.WebConfig.blindCookie.make(env.security.lilaCookie)(enable != "0")
    )

  def handlerNotFound(msg: Option[String])(using RequestHeader) =
    makeContext.flatMap:
      keyPages.notFound(msg)(using _)

  def captchaCheck(id: GameId) = Anon:
    env.game.captcha.validate(id, ~get("solution")).map { valid =>
      Ok(if valid then 1 else 0)
    }

  def webmasters = Open:
    Ok.page(views.site.page.webmasters)

  def lag = Open:
    Ok.page(views.site.ui.lag)

  def app = Open(serveApp)
  def appLang = LangPage(routes.Main.app)(serveApp)
  def mobile = Anon(MovedPermanently(routes.Main.app.url))
  def mobileLang(lang: Language) = Anon(MovedPermanently(routes.Main.appLang(lang).url))

  def redirectToAppStore = Anon:
    pageHit
    Redirect(StaticContent.appStoreUrl)

  def redirectToSwag = Anon:
    Redirect(StaticContent.swagUrl(env.security.geoIP(ctx.ip).so(_.countryCode)))

  private def serveApp(using Context) =
    pageHit
    FoundPage(env.cms.renderKey("mobile"))(views.mobile)

  def jslog(id: GameFullId) = Open:
    def report: Fu[Result] =
      env.round.selfReport(
        userId = ctx.userId,
        ip = ctx.ip,
        fullId = id,
        name = get("n") | "?"
      )
      NoContent.toFuccess
    // A crawler user agent must never suppress a signed-in player's report.
    if ctx.isAuth then report else NoCrawlers(report)

  val robots = Anon:
    Ok:
      if publicCrawlingAllowed
      then
        val origin = env.net.baseUrl.value
        val maps = "/sitemap.xml" :: Section.values.toList.map(_.path)
        StaticContent.robotsTxt + maps.map(path => s"Sitemap: $origin$path").mkString("\n", "\n", "\n")
      else "User-agent: *\nDisallow: /"

  val sitemap = Anon:
    renderSitemap(Section.values.toList)

  def sitemapSection(section: String) = Anon:
    Section.values.find(_.fileName == section) match
      case Some(found) => renderSitemap(List(found))
      case None => fuccess(NotFound)

  private def renderSitemap(sections: List[Section])(using RequestHeader): Fu[Result] =
    if !publicCrawlingAllowed then fuccess(NotFound)
    else
      val posts = if sections.contains(Section.Blog) then env.ublog.api.sitemapEntries else fuccess(Nil)
      val themes = if sections.contains(Section.Training) then
        env.puzzle.api.angles.map: angles =>
          angles.themes
            .flatMap(_.categories.flatMap(_.themes))
            .filter(_.count > 0)
            .map(_.theme)
            .distinct
            .map: theme =>
              if theme == lila.puzzle.PuzzleTheme.mix then routes.Puzzle.home.url
              else routes.Puzzle.show(theme.key.value).url
      else fuccess(Nil)
      for
        articles <- posts
        training <- themes
      yield
        val entries = sections.flatMap(PublicSitemap.entries(_, training, articles))
        Ok(lila.common.Sitemap.render(entries, env.net.baseUrl.value)).as("application/xml")

  // Use the same authority (including a configured port) as HttpFilter's canonical-host check.
  private def publicCrawlingAllowed(using req: RequestHeader): Boolean =
    env.net.crawlable && req.host == env.net.domain.value && env.mode.isProd

  def manifest = Anon:
    JsonOk:
      StaticContent.manifest(env.net)

  def getFishnet = Open:
    pageHit
    Ok.page(views.site.ui.getFishnet)

  def costs = Anon:
    pageHit
    Redirect:
      "https://docs.google.com/spreadsheets/d/1Si3PMUJGR9KrpE5lngSkHLJKJkb0ZuI4/preview"

  def contact = Open:
    pageHit
    Ok.page(views.site.page.contact)

  def faq = Open:
    pageHit
    Ok.page(views.site.page.faq)

  def temporarilyDisabled(@annotation.nowarn path: String) = Open:
    pageHit
    NotImplemented.page(views.site.message.temporarilyDisabled)

  def helpPath(path: String) = Open:
    path match
      case "keyboard-move" => Ok.snip(lila.web.ui.help.keyboardMove)
      case "voice/move" => Ok.snip(lila.web.ui.help.voiceMove)
      case "master" => Redirect(routes.TitleVerify.index.url)
      case _ => notFound

  def movedPermanently(to: String) = Anon:
    MovedPermanently(to)

  def instantChess = Open:
    pageHit
    if ctx.isAuth then Redirect(routes.Lobby.home)
    else
      Redirect(s"${routes.Lobby.home}#pool/10+0").withCookies:
        env.security.lilaCookie.withSession(remember = true): s =>
          s ++ lila.pref.Appearance.default.sessionValues

  def prometheusMetrics(key: String) = Anon:
    if key == env.web.config.prometheusKey
    then
      lila.web.PrometheusReporter
        .latestScrapeData()
        .fold(NotFound("No metrics found")): data =>
          lila.mon.prometheus.lines.update(data.lines.count.toDouble)
          Ok(data)
    else NotFound("Invalid prometheus key")

  def legacyQaQuestion(id: Int, @annotation.nowarn slug: String) = Anon:
    MovedPermanently:
      StaticContent.legacyQaQuestion(id)

  def devAsset(@annotation.nowarn v: String, path: String, file: String) = assetsC.at(path, file)

  def rootIcon(file: String) = Action:
    MovedPermanently(s"${env.net.assetBaseUrl}/assets/$file")

  def uploadImage(rel: String) = AuthBody(lila.web.HashedMultiPart(parse)) { ctx ?=> me ?=>
    (rel != "forumPostBody" && lila.core.security.canUploadImages(rel))
      .so:
        limit.imageUpload(rateLimited):
          ctx.body.body.file("image") match
            case None => JsonBadRequest("Image content only")
            case Some(image) =>
              val meta = lila.memo.PicfitApi.form.upload.bindFromRequest().value
              (for
                image <- env.memo.picfitApi.uploadFile(image, me, none, meta)
                maxWidth = lila.ui.bits.imageDesignWidth(rel)
                url = meta match
                  case Some(info) if maxWidth.exists(dw => info.dim.width > dw) =>
                    maxWidth.map(dw => env.memo.picfitUrl.resize(image.id, Left(dw)))
                  case _ => env.memo.picfitUrl.raw(image.id).some
              yield JsonOk(Json.obj("imageUrl" -> url))).recover:
                case lila.core.lilaism.LilaInvalid(msg) => UnprocessableEntity(jsonError(msg))
  }

  def imageUrl(id: ImageId, width: Int) = Auth { _ ?=> me ?=>
    if width < 1 then JsonBadRequest("Invalid width")
    else
      limit.imagePreview(me.userId, rateLimited):
        Found(env.memo.picfitApi.forDisplay(id)): image =>
          val size = width.min(lila.ui.bits.imageDesignWidth(image.id.value).getOrElse(1920))
          JsonOk(Json.obj("imageUrl" -> env.memo.picfitUrl.resize(image.id, Left(size))))
  }
