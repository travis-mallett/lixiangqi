package lila.video
package ui

import play.api.libs.json.Json
import scalalib.paginator.Paginator

import lila.core.config.NetDomain
import lila.core.perm.Granter
import lila.ui.*

import ScalatagsTemplate.{ *, given }

// Watch pages embed a provider's recording. Only its real upload date can describe the video.
private[video] object VideoObject:
  def apply(video: Video) =
    for
      uploaded <- video.metadata.publishedAt
      if video.isPublished && video.metadata.available && uploaded.isAfter(
        java.time.Instant.EPOCH
      ) && !uploaded.isAfter(nowInstant)
      thumbnail <- video.thumbnail.filter(_.startsWith("https://"))
    yield Json
      .obj(
        "@context" -> "https://schema.org",
        "@type" -> "VideoObject",
        "name" -> video.title,
        "inLanguage" -> video.languageTag,
        "thumbnailUrl" -> thumbnail,
        "uploadDate" -> uploaded.toString,
        "embedUrl" -> video.source.embedUrl(video.startTime)
      )
      .add("description" -> video.effectiveDescription.filter(_.nonEmpty))
      .add(
        "duration" -> video.metadata.duration
          .filter(_ > 0)
          .map(seconds => java.time.Duration.ofSeconds(seconds.toLong).toString)
      )

final class VideoUi(helpers: Helpers)(using NetDomain):
  import helpers.{ *, given }
  import trans.video as trv

  private def page(title: String, control: UserControl, home: Boolean = false)(using ctx: Context) =
    Page(title)
      .css("bits.video")
      .js(infiniteScrollEsmInit)
      .csp(csp => csp.copy(frameSrc = "https://player.bilibili.com" :: csp.frameSrc))
      .wrap: body =>
        main(cls := (if home then "video video-home page-wide force-ltr" else "video page-menu force-ltr"))(
          (!home).option(menu(control)),
          div(cls := "page-menu__content box")(adminTools, body)
        )

  private def adminTools(using Context) = Granter
    .opt(_.ManageVideos)
    .option:
      st.nav(cls := "video-admin-tools", aria.label := trans.web.videoVideoLibraryAdministration.txt())(
        a(cls := "button button-green text", dataIcon := Icon.PlusButton, href := routes.VideoAdmin.form)(
          trans.web.videoAddVideo.txt()
        ),
        a(cls := "button button-empty", href := routes.VideoAdmin.index())(trans.web.videoManageVideos.txt()),
        a(cls := "button button-empty", href := routes.VideoAdmin.reorder)(trans.web.videoReorder.txt()),
        a(cls := "button button-empty", href := routes.VideoAdmin.tags)(trv.manageTags())
      )

  def show(video: Video, similar: Seq[VideoView], control: UserControl)(using ctx: Context) =
    // Changing the navigation language or the previous filter does not translate a recording.
    val indexable = video.isPublished && video.metadata.available && control.query.isEmpty
    page(s"${video.title} • ${trv.freeChessVideos.txt()}", control)
      .flag(_.noRobots, !indexable)
      .copy(contentLanguage = Some(video.languageTag))
      .headAppend(frag(indexable.option(VideoObject(video).map(structuredData))))
      .graph(
        OpenGraph(
          title = trv.xByY.txt(video.title, video.author),
          description = shorten(
            video.effectiveDescription.filter(_.nonEmpty) | trv.xByY.txt(video.title, video.author),
            152
          ),
          url = routeUrl(routes.Video.show(video.id)),
          image = video.thumbnail.filter(_.startsWith("https://")).map(Url(_)),
          `type` = "video.other"
        )
      ):
        div(cls := "show")(
          div(cls := "embed")(
            iframe(
              id := "video-player",
              st.title := video.title,
              tpe := "text/html",
              src := video.source.embedUrl(video.startTime),
              st.frameborder := "0",
              frame.allowfullscreen,
              frame.credentialless
            )
          ),
          (!video.isPublished).option:
            div(cls := "video-status-banner")(
              strong(video.status.label),
              " — visible only to video editors. ",
              a(href := routes.VideoAdmin.edit(video.id))(trans.web.videoEditVideo.txt())
            )
          ,
          h1(cls := "box__pad")(
            a(
              cls := "is4 text",
              dataIcon := Icon.Back,
              href := control.pageUrl(langHref(routes.Video.index))
            ),
            video.title
          ),
          div(cls := "meta box__pad")(
            div(cls := "target__wrapper")(
              video.targets.map { t => div(cls := "target__box")(Target.name(t)) }
            ),
            a(
              cls := "author",
              href := control.pageUrl(langHref(routes.Video.author(video.author)))
            )(video.author),
            video.tags.map: tag =>
              a(
                cls := "tag",
                dataIcon := Icon.Tag,
                href := addQueryParams(langHref(routes.Video.index), Map("tag" -> tag))
              )(tag.capitalize),
            video.effectiveDescription.map: desc =>
              p(cls := "description")(richText(desc))
          ),
          div(cls := "similar list box__pad"):
            similar.map(card(_, control))
        )

  def home(sections: List[VideoSection], control: UserControl)(using Context) =
    page(trv.chessVideos.txt(), control, home = true)
      .flag(_.noRobots, sections.isEmpty)
      .graph(trv.chessVideos.txt(), trv.browseByLevel.txt(), routeUrl(routes.Video.index))
      .js(Esm("bits.video")):
        frag(
          standardFlash,
          boxTop(
            h1(trv.chessVideos()),
            div(cls := "video-home-actions")(
              searchForm(control.query),
              a(
                cls := "button button-empty",
                href := addQueryParams(langHref(routes.Video.index), Map("all" -> "1"))
              )(trv.seeAll())
            )
          ),
          p(cls := "video-home-intro box__pad")(trv.browseByLevel()),
          sections.map: section =>
            val categoryUrl = addQueryParams(langHref(routes.Video.index), Map("tag" -> section.tag.name))
            st.section(cls := "video-section box__pad")(
              div(cls := "video-section__heading")(
                h2(a(href := categoryUrl)(section.tag.name.capitalize)),
                a(cls := "button button-empty", href := categoryUrl)(trv.seeAll(), s" (${section.total})")
              ),
              section.tag.description.nonEmpty
                .option(p(cls := "video-section__description")(section.tag.description)),
              div(cls := "video-section__carousel")(
                div(cls := "list video-section__videos")(
                  section.videos.map(card(_, control.forTag(section.tag.name)))
                ),
                button(
                  cls := "video-section__previous",
                  tpe := "button",
                  dataIcon := Icon.LessThan,
                  aria.label := trans.study.back.txt(),
                  hidden := true
                ),
                button(
                  cls := "video-section__next",
                  tpe := "button",
                  dataIcon := Icon.GreaterThan,
                  aria.label := trans.site.next.txt(),
                  hidden := true
                )
              )
            )
          ,
          sections.isEmpty.option(p(cls := "box__pad")(trv.noVideosForTheseTags()))
        )

  private def sortForm(control: UserControl)(using Context) =
    form(cls := "video-sort", method := "get", action := langHref(routes.Video.index))(
      control.filter.tags.map(tag => input(tpe := "hidden", name := "tag", value := tag)),
      control.allVideos.option(input(tpe := "hidden", name := "all", value := "1")),
      label(`for` := "video-sort")(trans.search.sortBy()),
      select(id := "video-sort", name := "sort")(
        List(
          "curated" -> trv.curatedOrder.txt(),
          "uploaded" -> trv.uploadNewest.txt(),
          "oldest" -> trv.uploadOldest.txt(),
          "views" -> trv.mostViewed.txt(),
          "title" -> trv.titleOrder.txt()
        ).map: (key, text) =>
          VideoSortSelectOption(control.sort, key, text)
      ),
      button(cls := "button", tpe := "submit")(trans.site.apply())
    )

  def index(
      videos: Paginator[VideoView],
      control: UserControl,
      category: Option[VideoTag] = None
  )(using ctx: Context) =
    val tagString = control.filter.tags.nonEmptyOption.so(_.mkString(" + ") + " • ")
    page(s"${tagString}${trv.freeChessVideos.txt()}", control)
      .flag(
        _.noRobots,
        videos.currentPageResults.isEmpty || control.filter.tags.sizeIs > 1 || control.sort != VideoSort.Curated
      )
      .graph(
        title = tagString + trv.xFreeCarefullyCurated.txt(videos.nbResults.localize),
        description = category
          .map(_.description)
          .filter(_.nonEmpty)
          .map(shorten(_, 152))
          .getOrElse:
            val count = videos.nbResults.localize
            val summary =
              if tagString.nonEmpty then trv.xWithTagsY.txt(count, control.filter.tags.mkString(" + "))
              else trv.xCuratedChessVideos.txt(count)
            s"$summary • ${trv.freeForAll.txt()}"
        ,
        url = pathUrl(control.pageUrl(routes.Video.index.url, videos.currentPage))
      ):
        frag(
          standardFlash,
          boxTop(
            h1(
              if control.filter.tags.nonEmpty then
                frag(category.fold(control.filter.tags.mkString(" + "))(_.name).capitalize)
              else trv.chessVideos()
            ),
            searchForm(control.query)
          ),
          category
            .filter(_.description.nonEmpty)
            .map(tag => p(cls := "video-section__description box__pad")(tag.description)),
          div(cls := "box__pad")(
            sortForm(control),
            (control.sort.key == "views").option(p(cls := "video-sort__help")(trv.libraryViewsHelp())),
            (control.sort == VideoSort.Uploaded || control.sort == VideoSort.UploadedOldest)
              .option(p(cls := "video-sort__help")(trv.uploadDateHelp()))
          ),
          div(cls := "list box__pad infinite-scroll")(
            videos.currentPageResults.map { card(_, control) },
            (videos.currentPageResults.sizeIs < 4).option(
              div(cls := s"not_much nb_${videos.nbResults}")(
                if videos.currentPageResults.isEmpty then trv.noVideosForTheseTags()
                else trv.thatsAllWeGotForTheseTags(),
                br,
                control.filter.tags.map { tag =>
                  frag(
                    a(
                      cls := "tag",
                      dataIcon := Icon.Tag,
                      href := addQueryParams(langHref(routes.Video.index), Map("tag" -> tag))
                    )(tag.capitalize),
                    " "
                  )
                },
                br,
                br,
                a(href := langHref(routes.Video.index), cls := "button")(trans.site.clearSearch())
              )
            ),
            pagerNext(
              videos,
              np => control.pageUrl(langHref(routes.Video.index), np)
            )
          )
        )

  private def menu(control: UserControl)(using ctx: Context) =
    st.aside(cls := "page-menu__menu")(
      lila.ui.bits.subnav(
        control.tags.map: t =>
          val checked = control.filter.tags contains t.tag
          a(
            cls := List(
              "checked" -> checked,
              "full" -> (checked || t.nb > 0),
              "empty" -> !(checked || t.nb > 0)
            ),
            href := (checked || t.nb > 0)
              .option(control.toggleTag(t.tag).pageUrl(langHref(routes.Video.index)))
          )(
            span(t.tag.capitalize),
            (!checked && t.nb > 0).option(em(t.nb))
          )
      ),
      div(cls := "under-tags")(
        if control.filter.tags.nonEmpty then
          a(cls := "button button-empty", href := langHref(routes.Video.index))(trans.site.clearSearch())
        else a(dataIcon := Icon.Tag, href := langHref(routes.Video.tags))(trv.viewMoreTags())
      )
    )

  def card(vv: VideoView, control: UserControl)(using ctx: Context): Frag =
    a(
      cls := "card paginated",
      href := control.cardUrl(langHref(routes.Video.show(vv.video.id)))
    )(
      vv.view.option(span(cls := "view")("watched")),
      span(
        cls := List("img" -> true, "missing" -> vv.video.thumbnail.isEmpty),
        vv.video.thumbnail.map(url => style := s"background-image: url($url)")
      )(
        vv.video.durationString.map(span(cls := "duration")(_))
      ),
      span(cls := "info")(
        span(cls := "title")(vv.video.title),
        span(cls := "byline")(vv.video.author)
      ),
      span(cls := "reveal")(
        span(cls := "full-title")(vv.video.title),
        span(cls := "author")(vv.video.author),
        span(cls := "target")(vv.video.targets.map { t => div(cls := "target__box")(Target.name(t)) })
      )
    )

  def author(name: String, videos: Paginator[VideoView], control: UserControl)(using ctx: Context) =
    val path = routes.Video.author(name).url
    page(s"$name • ${trv.freeChessVideos.txt()}", control)
      .flag(_.noRobots, videos.currentPageResults.isEmpty || control.query.isDefined)
      .canonical(pathUrl(if videos.currentPage > 1 then s"$path?page=${videos.currentPage}" else path)):
        frag(
          boxTop(
            h1(
              a(
                cls := "is4 text",
                dataIcon := Icon.Back,
                href := control.pageUrl(langHref(routes.Video.index))
              ),
              name
            ),
            span(trv.nbVideosFound.plural(videos.nbResults, videos.nbResults.localize))
          ),
          div(cls := "list infinite-scroll box__pad")(
            videos.currentPageResults.map { card(_, control) },
            pagerNext(
              videos,
              np => control.pageUrl(langHref(routes.Video.author(name)), np)
            )
          )
        )

  def notFound(control: UserControl)(using ctx: Context) =
    page(trv.videoNotFound.txt(), control).flag(_.noRobots):
      boxTop(
        h1(
          a(
            cls := "is4 text",
            dataIcon := Icon.Back,
            href := s"${langHref(routes.Video.index)}"
          ),
          trv.videoNotFound()
        )
      )

  def searchForm(query: Option[String])(using Context) =
    form(cls := "search", method := "GET", action := langHref(routes.Video.index)):
      input(
        aria.label := trans.search.search.txt(),
        placeholder := trans.search.search.txt(),
        tpe := "text",
        name := "q",
        value := query
      )

  def tags(ts: List[TagNb], control: UserControl)(using ctx: Context) =
    page(s"${trans.site.tags.txt()} • ${trv.freeChessVideos.txt()}", control)
      .flag(_.noRobots, ts.isEmpty || control.query.isDefined)
      .canonical(routeUrl(routes.Video.tags)):
        frag(
          boxTop(
            h1(
              a(
                cls := "text",
                dataIcon := Icon.Back,
                href := control.pageUrl(langHref(routes.Video.index))
              )(
                trv.allNbVideoTags(ts.size.toString())
              )
            )
          ),
          div(cls := "tag-list box__pad")(
            ts.sortBy(_.tag).map { t =>
              a(cls := "tag", href := addQueryParams(langHref(routes.Video.index), Map("tag" -> t.tag)))(
                t.tag.capitalize,
                em(" " + t.nb)
              )
            }
          )
        )

  def search(videos: Paginator[VideoView], control: UserControl)(using Context) =
    page(s"${control.query.getOrElse(trans.site.search.txt())} • ${trv.freeChessVideos.txt()}", control)
      .flag(_.noRobots):
        frag(
          boxTop(
            h1(trv.nbVideosFound.plural(videos.nbResults, videos.nbResults.localize)),
            searchForm(control.query)
          ),
          div(cls := "list infinitescroll box__pad")(
            videos.currentPageResults.map { card(_, control) },
            (videos.currentPageResults.sizeIs < 4).option(
              div(cls := s"not_much nb_${videos.nbResults}")(
                if videos.currentPageResults.isEmpty then trans.site.thereAreNoResultsForX(~control.query)
                else trv.thatsAllWeGotForThisSearchX(~control.query),
                br,
                br,
                a(href := langHref(routes.Video.index), cls := "button")(trans.site.clearSearch())
              )
            ),
            pagerNext(videos, np => control.pageUrl(langHref(routes.Video.index), np))
          )
        )

private[video] object VideoSortSelectOption:
  import lila.ui.ScalatagsTemplate.*

  def apply(sort: VideoSort, key: String, text: String): Frag =
    st.option(value := key, (sort.key == key).option(st.selected))(text)
