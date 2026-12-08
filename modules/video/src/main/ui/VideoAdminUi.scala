package lila.video
package ui

import play.api.data.Form
import scalalib.paginator.Paginator

import lila.ui.*
import ScalatagsTemplate.{ *, given }

final class VideoAdminUi(helpers: Helpers):
  import helpers.{ *, given }
  import trans.video as trv

  private val dataPreviewUrl = attr("data-preview-url")
  private val dataVideoId = attr("data-video-id")
  private val dataTagValue = attr("data-tag")

  private def page(title: String)(body: Frag) =
    Page(title)
      .css("bits.video")
      .js(Esm("bits.videoAdmin"))
      .js(infiniteScrollEsmInit):
        main(cls := "page-wide box video-admin")(body)

  def index(
      videos: Paginator[Video],
      activeStatus: Option[VideoStatus],
      needsAttention: Boolean,
      query: Option[String]
  )(using Context) =
    page(trans.web.videoManageVideoLibrary.txt()):
      frag(
        boxTop(
          div(cls := "video-admin-heading")(
            span(cls := "video-admin-heading__eyebrow")(trans.web.videoContentManager.txt()),
            h1(trans.site.videoLibrary.txt()),
            p(trans.web.videoReviewOrganizeAndPublishExternallyHostedVideos.txt())
          ),
          div(cls := "box__top__actions")(
            a(cls := "button button-empty", href := routes.Video.index, dataIcon := Icon.Eye)(
              trans.web.videoViewLibrary.txt()
            ),
            a(cls := "button button-empty", href := routes.VideoAdmin.reorder)(trans.web.videoReorder.txt()),
            a(cls := "button button-empty", href := routes.VideoAdmin.tags)(trv.manageTags()),
            a(
              cls := "button button-green text",
              dataIcon := Icon.PlusButton,
              href := routes.VideoAdmin.form
            )(trans.web.videoAddVideo.txt())
          )
        ),
        standardFlash,
        div(cls := "video-admin-workspace")(
          st.nav(cls := "video-admin-tabs", aria.label := trans.web.videoVideoStatus.txt())(
            filterLink("All", none, attention = false, activeStatus.isEmpty && !needsAttention),
            VideoStatus.values.map: status =>
              filterLink(status.label, status.some, attention = false, activeStatus.contains(status)),
            filterLink("Needs attention", none, attention = true, needsAttention)
          ),
          div(cls := "video-admin-toolbar")(
            form(cls := "video-admin-search", method := "get", action := routes.VideoAdmin.index())(
              activeStatus.map(status => input(tpe := "hidden", name := "status", value := status.key)),
              needsAttention.option(input(tpe := "hidden", name := "attention", value := "1")),
              input(
                cls := "form-control",
                tpe := "search",
                name := "q",
                value := query,
                aria.label := trans.web.videoSearchVideos.txt(),
                placeholder := trans.web.videoSearchByTitleChannelOrTag.txt()
              ),
              query.map(_ =>
                a(cls := "video-admin-search__clear", href := routes.VideoAdmin.index())(
                  trans.web.videoClear.txt()
                )
              ),
              button(cls := "button text", tpe := "submit", dataIcon := Icon.Search)(
                trans.web.videoSearch.txt()
              )
            ),
            span(cls := "video-admin-result-count")(
              strong(videos.nbResults),
              if videos.nbResults == 1 then " video" else " videos"
            )
          ),
          if videos.currentPageResults.isEmpty then
            div(cls := "video-admin-empty")(
              h2(if query.isDefined then "No matching videos" else "No videos here yet"),
              p(
                if query.isDefined then "Try a different search or status filter."
                else "Add an externally hosted video to start building the library."
              ),
              a(
                cls := "button button-green text",
                dataIcon := Icon.PlusButton,
                href := routes.VideoAdmin.form
              )(
                trans.web.videoAddVideo.txt()
              )
            )
          else
            div(cls := "table-responsive video-admin-table-wrap")(
              table(cls := "slist video-admin-list")(
                thead(
                  tr(
                    th(trans.web.videoVideo.txt()),
                    th(cls := "video-admin-list__provider-column")(trans.web.videoProvider.txt()),
                    th(cls := "video-admin-list__status-column")(trans.web.videoStatus.txt()),
                    th(cls := "video-admin-list__updated-column")(trans.web.videoUpdated.txt()),
                    th(cls := "video-admin-list__actions-column")(trans.web.videoActions.txt())
                  )
                ),
                tbody(cls := "infinite-scroll")(
                  videos.currentPageResults.map(videoRow),
                  pagerNextTable(
                    videos,
                    page =>
                      addQueryParams(
                        routes.VideoAdmin.index().url,
                        Map(
                          "page" -> page.toString,
                          "status" -> activeStatus.fold("")(_.key),
                          "attention" -> needsAttention.so("1"),
                          "q" -> query.getOrElse("")
                        ).filter(_._2.nonEmpty)
                      )
                  )
                )
              )
            )
        )
      )

  private def filterLink(
      label: String,
      status: Option[VideoStatus],
      attention: Boolean,
      active: Boolean
  ) =
    a(
      cls := active.option("active"),
      href := addQueryParams(
        routes.VideoAdmin.index().url,
        status.fold(Map.empty[String, String]) { value => Map("status" -> value.key) } ++
          attention.option(Map("attention" -> "1")).getOrElse(Map.empty)
      )
    )(label)

  private def videoRow(video: Video)(using Translate) =
    tr(
      td(
        div(cls := "video-admin-list__video")(
          div(cls := "video-admin-list__thumbnail")(
            video.thumbnail.fold[Frag](span(trans.web.videoNoThumbnail.txt()))(url =>
              img(src := url, alt := "")
            )
          ),
          div(cls := "video-admin-list__copy")(
            a(cls := "video-admin-list__title", href := routes.VideoAdmin.edit(video.id))(video.title),
            div(cls := "video-admin-list__byline")(video.author),
            video.tags.nonEmpty.option:
              div(cls := "video-admin-list__tags")(
                video.tags.take(3).map(tag => span(tag)),
                (video.tags.size > 3).option(span(s"+${video.tags.size - 3}"))
              )
            ,
            div(cls := "video-admin-list__mobile-meta")(
              span(video.source.provider.label),
              span(cls := s"video-status video-status--${video.status.key}")(video.status.label),
              momentFromNow(video.updatedAt)
            ),
            video.metadata.error.map(error => small(cls := "error")(error)),
            (!video.metadata.available).option(small(cls := "error")("Provider reports unavailable"))
          )
        )
      ),
      td(cls := "video-admin-list__provider-column")(
        span(cls := "video-provider-badge")(video.source.provider.label)
      ),
      td(cls := "video-admin-list__status-column")(
        span(cls := s"video-status video-status--${video.status.key}")(video.status.label)
      ),
      td(cls := "video-admin-list__updated-column")(momentFromNow(video.updatedAt)),
      td(cls := "video-admin-list__actions-column")(
        div(cls := "video-admin-list__actions")(
          a(cls := "button button-empty", href := routes.VideoAdmin.edit(video.id), dataIcon := Icon.Pencil)(
            trans.web.videoEdit.txt()
          ),
          a(cls := "button button-empty", href := routes.Video.show(video.id), dataIcon := Icon.Eye)(
            trans.web.videoView.txt()
          ),
          video.status match
            case VideoStatus.Published => statusForm(video, VideoStatus.Draft, "Unpublish")
            case VideoStatus.Draft => statusForm(video, VideoStatus.Published, "Publish")
            case VideoStatus.Archived => statusForm(video, VideoStatus.Draft, "Restore")
        )
      )
    )

  private def statusForm(video: Video, status: VideoStatus, label: String) =
    postForm(cls := "inline", action := routes.VideoAdmin.status(video.id, status.key))(
      button(cls := "button button-empty", tpe := "submit")(label)
    )

  def create(form: Form[VideoForm.Data], tags: List[TagNb])(using Context) =
    editPage("Add video", form, none, tags, routes.VideoAdmin.create)

  def edit(video: Video, form: Form[VideoForm.Data], tags: List[TagNb])(using Context) =
    editPage(s"Edit ${video.title}", form, video.some, tags, routes.VideoAdmin.update(video.id))

  private def editPage(
      pageTitle: String,
      form: Form[VideoForm.Data],
      video: Option[Video],
      tags: List[TagNb],
      submitAction: play.api.mvc.Call
  )(using Context) =
    val selectedTags = form("tags").value.toList
      .flatMap(_.split("[,;\\n]"))
      .map(_.trim.toLowerCase)
      .filter(_.nonEmpty)
      .toSet
    page(pageTitle):
      frag(
        boxTop(
          div(cls := "video-admin-heading")(
            span(cls := "video-admin-heading__eyebrow")(video.fold("New library item")(_ => "Video details")),
            h1(pageTitle),
            p(
              video.fold("Add a YouTube or Bilibili video without uploading media to Lixiangqi."): current =>
                s"${current.source.provider.label} • ${current.status.label}"
            )
          ),
          div(cls := "box__top__actions")(
            a(cls := "button button-empty", href := routes.VideoAdmin.index())(
              trans.web.videoBackToVideos.txt()
            ),
            video.map: current =>
              a(cls := "button button-empty", href := routes.Video.show(current.id), dataIcon := Icon.Eye)(
                trans.web.videoPreview.txt()
              ),
            video.map: current =>
              postForm(cls := "inline", action := routes.VideoAdmin.refresh(current.id))(
                button(cls := "button button-empty", tpe := "submit", dataIcon := Icon.Reload)(
                  trans.web.videoRefreshMetadata.txt()
                )
              )
          )
        ),
        standardFlash,
        div(cls := "video-admin-form box-pad")(
          postForm(cls := "form3 video-editor", action := submitAction)(
            form3.globalError(form),
            st.section(cls := "video-editor-card video-editor-source")(
              div(cls := "video-editor-card__heading")(
                div(
                  h2(trans.web.videoVideoSource.txt()),
                  p(trans.web.videoPasteThePublicVideoURLThenImport.txt())
                ),
                span(cls := "video-editor-step")("1")
              ),
              form3.group(
                form("sourceUrl"),
                "External video URL",
                help = frag("YouTube and Bilibili links are supported.").some
              ): field =>
                div(cls := "video-source-input")(
                  form3
                    .input(field, typ = "url")(autofocus, placeholder := "https://www.youtube.com/watch?v=…"),
                  button(
                    cls := "button video-metadata-preview",
                    tpe := "button",
                    dataPreviewUrl := routes.VideoAdmin.preview.url
                  )(trans.web.videoFetchDetails.txt())
                ),
              div(cls := "video-metadata-result", aria.live := "polite")(
                video match
                  case Some(current) =>
                    frag(
                      current.thumbnail.map(url =>
                        img(src := url, alt := trans.web.videoVideoThumbnail.txt())
                      ),
                      div(cls := "video-metadata-result__copy")(
                        strong(s"${current.source.provider.label} video connected"),
                        span("Metadata last checked ", momentFromNow(current.metadata.refreshedAt)),
                        current.metadata.error.map(error => span(cls := "error")(error)),
                        (!current.metadata.available).option(
                          span(cls := "error")(trans.web.videoProviderReportsUnavailable.txt())
                        )
                      )
                    )
                  case None =>
                    div(cls := "video-metadata-result__empty")(
                      strong(trans.web.videoNoPreviewYet.txt()),
                      span(trans.web.videoFetchDetailsToVerifyTheLinkAnd.txt())
                    )
              )
            ),
            div(cls := "video-editor-layout")(
              st.section(cls := "video-editor-card video-editor-details")(
                div(cls := "video-editor-card__heading")(
                  div(
                    h2(trans.web.videoDetails.txt()),
                    p(trans.web.videoDescribeTheVideoSoPeopleCanFind.txt())
                  ),
                  span(cls := "video-editor-step")("2")
                ),
                form3.split(
                  form3.group(form("title"), "Title", half = true)(form3.input(_)),
                  form3.group(form("author"), "Author or channel", half = true)(form3.input(_))
                ),
                form3.group(
                  form("description"),
                  "Description",
                  help = frag(trans.web.videoOptionalIfLeftBlankTheProviderDescription.txt()).some
                )(form3.textarea(_)(rows := 7)),
                form3.group(
                  form("tags"),
                  "Tags",
                  help = frag(trans.web.videoAddUpTo20TagsWithCommas.txt()).some
                ): field =>
                  div(cls := "video-tag-picker")(
                    div(cls := "video-tag-picker__selected", aria.live := "polite")(
                      selectedTags.toList.sorted.map: tag =>
                        span(cls := "video-tag-chip")(
                          span(tag),
                          button(
                            cls := "video-tag-remove",
                            tpe := "button",
                            dataTagValue := tag,
                            aria.label := s"Remove $tag tag"
                          )("×")
                        )
                    ),
                    form3.input(field)(placeholder := trans.web.videoTypeATagThenAddAComma.txt()),
                    tags.nonEmpty.option:
                      div(cls := "video-tag-picker__popular")(
                        span(cls := "video-tag-picker__label")(trans.web.videoExistingTags.txt()),
                        div(cls := "video-tag-picker__options")(
                          tags
                            .sortBy(tag => (-tag.nb, tag.tag))
                            .map: tag =>
                              val selected = selectedTags.contains(tag.tag)
                              button(
                                cls := List("video-tag-option" -> true, "is-selected" -> selected),
                                tpe := "button",
                                dataTagValue := tag.tag,
                                aria.pressed := selected.toString
                              )(span(tag.tag), small(tag.nb))
                        )
                      )
                  )
              ),
              st.aside(cls := "video-editor-sidebar")(
                st.section(cls := "video-editor-card")(
                  div(cls := "video-editor-card__heading")(
                    div(
                      h2(trans.web.videoAudiencePlayback.txt()),
                      p(trans.web.videoControlWhereThisLessonFitsInThe.txt())
                    ),
                    span(cls := "video-editor-step")("3")
                  ),
                  form3.group(
                    form("targets"),
                    "Skill levels",
                    klass = "video-target-options",
                    help = frag(trans.web.videoChooseEveryLevelThatBenefitsFromThis.txt()).some
                  ): field =>
                    checkboxes(
                      field,
                      Target.choices,
                      form.value.fold(Set.empty[Int])(_.targets.toSet),
                      "video-target-"
                    ),
                  form3.split(
                    form3.group(
                      form("lang"),
                      "Language",
                      half = true,
                      help = frag(trans.web.videoExampleEnZhOrVi.txt()).some
                    )(form3.input(_)),
                    form3.group(
                      form("startTime"),
                      "Start at",
                      half = true,
                      help = frag(trans.web.videoSecondsFromTheBeginning.txt()).some
                    )(form3.input(_, typ = "number"))
                  )
                ),
                st.section(cls := "video-editor-card")(
                  div(cls := "video-editor-card__heading")(
                    div(
                      h2(trans.web.videoVisibility.txt()),
                      p(trans.web.videoChooseWhetherTheVideoIsReadyFor.txt())
                    ),
                    span(cls := "video-editor-step")("4")
                  ),
                  form3.group(form("status"), "Status")(
                    form3.select(_, VideoStatus.choices)
                  ),
                  form3.checkboxGroup(
                    form("ads"),
                    "Contains paid promotion",
                    help = frag(trans.web.videoLabelExternallySponsoredOrPromotionalContent.txt()).some
                  )
                )
              )
            ),
            form3.actions(
              a(cls := "button button-empty", href := routes.VideoAdmin.index())(trans.site.cancel.txt()),
              form3.submit(video.fold("Add video")(_ => "Save changes"))
            )
          ),
          video
            .filterNot(_.status == VideoStatus.Archived)
            .map: current =>
              div(cls := "video-danger-zone")(
                div(
                  strong(trans.web.videoArchiveVideo.txt()),
                  p(trans.web.videoRemoveThisVideoFromNormalManagementViews.txt())
                ),
                postForm(action := routes.VideoAdmin.status(current.id, VideoStatus.Archived.key))(
                  button(
                    cls := "button button-red button-empty yes-no-confirm",
                    tpe := "submit",
                    dataIcon := Icon.Trash,
                    title := trans.web.videoArchiveThisVideo.txt()
                  )(trans.web.videoArchiveVideo.txt())
                )
              )
        )
      )

  def tags(tags: List[VideoTag])(using Context) =
    page(trv.manageTags.txt()):
      frag(
        boxTop(
          div(cls := "video-admin-heading")(h1(trv.manageTags()), p(trv.tagOrderHelp())),
          a(cls := "button button-empty", href := routes.VideoAdmin.index())(trv.backToVideos())
        ),
        standardFlash,
        div(cls := "video-admin-reorder box-pad")(
          postForm(action := routes.VideoAdmin.tagsReorder)(
            input(
              tpe := "hidden",
              id := "video-order-value",
              name := "order",
              value := tags.map(_.name).mkString(",")
            ),
            ol(cls := "video-reorder-list video-tag-reorder-list")(
              tags.map: tag =>
                li(dataVideoId := tag.name)(
                  span(cls := "video-reorder-handle", dataIcon := Icon.Move, aria.hidden := "true"),
                  span(cls := "video-reorder-copy")(
                    a(href := routes.VideoAdmin.tagEdit(tag.name))(strong(tag.name)),
                    small(tag.description)
                  ),
                  a(cls := "button button-empty", href := routes.VideoAdmin.tagEdit(tag.name))(trv.editTag()),
                  reorderButtons
                )
            ),
            div(cls := "form-actions single")(
              button(cls := "button submit", tpe := "submit", tags.isEmpty.option(disabled := true))(
                trv.saveOrder()
              )
            )
          )
        )
      )

  def tagEdit(tag: VideoTag, form: Form[(String, String)], videos: List[Video])(using Context) =
    val positions = form("order").value.toList.flatMap(_.split(',')).map(_.trim).zipWithIndex.toMap
    val ordered = videos.sortBy(video => positions.getOrElse(video.id, Int.MaxValue))
    page(tag.name):
      frag(
        boxTop(
          h1(tag.name),
          a(cls := "button button-empty", href := routes.VideoAdmin.tags)(trv.manageTags())
        ),
        standardFlash,
        div(cls := "video-admin-reorder box-pad")(
          postForm(cls := "form3", action := routes.VideoAdmin.tagUpdate(tag.name))(
            form3.globalError(form),
            form3.group(form("description"), trv.tagDescription())(
              form3.textarea(_)(rows := 3, maxlength := 2000)
            ),
            h2(trv.reorderVideos()),
            p(trv.videoOrderHelp()),
            input(
              tpe := "hidden",
              id := "video-order-value",
              name := "order",
              value := ordered.map(_.id).mkString(",")
            ),
            ol(cls := "video-reorder-list")(
              ordered.map: video =>
                li(dataVideoId := video.id)(
                  span(cls := "video-reorder-handle", dataIcon := Icon.Move, aria.hidden := "true"),
                  div(cls := "video-reorder-thumbnail")(
                    video.thumbnail.map(url => img(src := url, alt := ""))
                  ),
                  span(cls := "video-reorder-copy")(strong(video.title), small(video.author)),
                  reorderButtons
                )
            ),
            div(cls := "form-actions single")(
              button(cls := "button submit", tpe := "submit")(trans.site.save())
            )
          )
        )
      )

  private def reorderButtons(using Context) =
    span(cls := "video-reorder-buttons")(
      button(
        cls := "button button-empty video-reorder-up",
        tpe := "button",
        dataIcon := Icon.UpTriangle,
        aria.label := trv.moveUp.txt()
      ),
      button(
        cls := "button button-empty video-reorder-down",
        tpe := "button",
        dataIcon := Icon.DownTriangle,
        aria.label := trv.moveDown.txt()
      )
    )

  def reorder(videos: List[Video])(using Context) =
    page(trans.web.videoReorderVideoLibrary.txt()):
      frag(
        boxTop(
          div(cls := "video-admin-heading")(
            span(cls := "video-admin-heading__eyebrow")(trans.web.videoLibraryOrganization.txt()),
            h1(trans.web.videoReorderVideos.txt()),
            p(trans.web.videoSetTheDefaultOrderVisitorsSeeIn.txt())
          ),
          div(cls := "box__top__actions")(
            a(cls := "button button-empty", href := routes.VideoAdmin.index())(
              trans.web.videoBackToVideos.txt()
            ),
            a(cls := "button button-empty", href := routes.Video.index)(trans.web.videoViewLibrary.txt())
          )
        ),
        standardFlash,
        div(cls := "video-admin-reorder box-pad")(
          div(cls := "video-admin-reorder__intro")(
            strong(trans.web.videoPublishedVideos.txt()),
            p(trans.web.videoDragEachRowByItsHandleOr.txt())
          ),
          postForm(action := routes.VideoAdmin.reorderApply)(
            input(
              tpe := "hidden",
              id := "video-order-value",
              name := "order",
              value := videos.map(_.id).mkString(",")
            ),
            ol(cls := "video-reorder-list")(
              videos.map: video =>
                li(dataVideoId := video.id)(
                  span(cls := "video-reorder-handle", dataIcon := Icon.Move, aria.hidden := "true"),
                  div(cls := "video-reorder-thumbnail")(
                    video.thumbnail.fold[Frag](span(trans.web.videoNoThumbnail.txt()))(url =>
                      img(src := url, alt := "")
                    )
                  ),
                  span(cls := "video-reorder-copy")(strong(video.title), small(video.author)),
                  span(cls := "video-reorder-buttons")(
                    button(
                      cls := "button button-empty video-reorder-up",
                      tpe := "button",
                      dataIcon := Icon.UpTriangle,
                      aria.label := s"Move ${video.title} up"
                    ),
                    button(
                      cls := "button button-empty video-reorder-down",
                      tpe := "button",
                      dataIcon := Icon.DownTriangle,
                      aria.label := s"Move ${video.title} down"
                    )
                  )
                )
            ),
            div(cls := "form-actions single")(
              button(cls := "button submit text", dataIcon := Icon.Checkmark, tpe := "submit")(
                trans.web.videoSaveOrder.txt()
              )
            )
          )
        )
      )
