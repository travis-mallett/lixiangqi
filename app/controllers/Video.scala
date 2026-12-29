package controllers

import play.api.mvc.Result
import scalalib.model.Language
import scalalib.paginator.Paginator

import lila.app.{ *, given }
import lila.video.{ Filter, UserControl, VideoSort, VideoView, View }

final class Video(env: Env) extends LilaController(env):

  import env.video.api

  private def WithUserControl[A](f: UserControl => Fu[A])(using ctx: Context): Fu[A] =
    val reqTags = ctx.req.queryString
      .get("tag")
      .fold(
        get("tags").so(_.split('/').toList)
      )(_.toList)
      .map(_.trim.toLowerCase(java.util.Locale.ROOT))
      .filter(_.nonEmpty)
      .distinct
    api.tag
      .paths(reqTags)
      .map: tags =>
        UserControl(
          filter = Filter(reqTags),
          tags = tags,
          query = get("q").filter(_.trim.nonEmpty),
          sort = VideoSort.byKey(get("sort").getOrElse("")),
          allVideos = getBool("all")
        )
      .flatMap(f)

  def index = Open(serveIndex)
  def indexLang = LangPage(routes.Video.index)(serveIndex)

  private def listing(requested: Int, videos: Paginator[VideoView], allowEmpty: Boolean = false)(
      page: => lila.ui.Page
  )(using Context): Fu[Result] =
    if missingPage(requested, videos) then notFound
    else if !allowEmpty && videos.currentPageResults.isEmpty then NotFound.page(page)
    else Ok.page(page)

  private def serveIndex(using ctx: Context) = NoBot:
    pageHit
    val page = getInt("page") | 1
    if page < 1 then notFound
    else
      WithUserControl: control =>
        control.query match
          case Some(query) =>
            api.video
              .search(ctx.me, query, page)
              .flatMap: videos =>
                listing(page, videos, allowEmpty = true)(views.video.search(videos, control))
          case None if control.filter.tags.isEmpty && !control.allVideos =>
            if page > 1 then notFound
            else Ok.async(api.video.home(ctx.me).map(views.video.home(_, control)))
          case None if control.filter.tags.size == 1 =>
            api.video
              .byTag(ctx.me, control.filter.tags.head, control.sort, page)
              .zip(api.tag.find(control.filter.tags.head))
              .flatMap: (videos, category) =>
                listing(page, videos)(views.video.index(videos, control, category))
          case None =>
            api.video
              .byTags(ctx.me, control.filter.tags, page, control.sort)
              .flatMap: videos =>
                // The native library also requests all=1. A new library can legitimately be empty.
                listing(page, videos, allowEmpty = control.filter.tags.isEmpty)(
                  views.video.index(videos, control)
                )

  def show(id: String) = Open(serveShow(id))
  def showLang(lang: Language, id: String) = LangPage(routes.Video.show(id))(serveShow(id))(lang)
  private def serveShow(id: String)(using ctx: Context) =
    WithUserControl: control =>
      api.video
        .findVisible(id, isGrantedOpt(_.ManageVideos))
        .flatMap:
          case None => NotFound.page(views.video.notFound(control))
          case Some(video) =>
            api.video
              .similar(ctx.me, video, 9)
              .zip(ctx.userId.so { userId =>
                api.view.add(View.make(videoId = video.id, userId = userId))
              })
              .flatMap { (similar, _) =>
                Ok.page(views.video.show(video, similar, control))
              }

  def author(author: String) = Open(serveAuthor(author))
  def authorLang(lang: Language, author: String) =
    LangPage(routes.Video.author(author))(serveAuthor(author))(lang)
  private def serveAuthor(author: String)(using ctx: Context) =
    val page = getInt("page") | 1
    if page < 1 then notFound
    else
      WithUserControl: control =>
        api.video
          .byAuthor(ctx.me, author, page)
          .flatMap: videos =>
            listing(page, videos)(views.video.author(author, videos, control))

  def tags = Open(serveTags)
  def tagsLang = LangPage(routes.Video.tags)(serveTags)
  private def serveTags(using ctx: Context) =
    WithUserControl: control =>
      Ok.async:
        api.tag.allPopular.map:
          views.video.tags(_, control)
