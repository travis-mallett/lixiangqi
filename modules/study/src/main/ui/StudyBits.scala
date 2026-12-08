package lila.study
package ui

import lila.common.String.removeMultibyteSymbols
import lila.core.study.StudyOrder
import lila.ui.*

import ScalatagsTemplate.{ *, given }

final class StudyBits(helpers: Helpers):
  import helpers.{ *, given }

  def withVariant(call: Call, variant: Option[lila.xiangqi.GameVariant]): String =
    variant.fold(call.url)(v => addQueryParam(call.url, "variant", v.key))

  def orderSelect(
      order: StudyOrder,
      active: StudyGroup,
      url: StudyOrder => Call,
      variant: Option[lila.xiangqi.GameVariant] = None
  )(using Context) =
    val orders =
      if active == StudyGroup.search then Orders.search
      else if active == StudyGroup.all then Orders.withoutSelector
      else if active.isTopic then Orders.list
      else Orders.withoutMine
    lila.ui.bits.mselect(
      "orders",
      span(Orders.name(order)()),
      orders.map: o =>
        a(href := withVariant(url(o), variant), cls := (order == o).option("current"))(Orders.name(o)())
    )

  def variantFilter(variant: Option[lila.xiangqi.GameVariant], baseUrl: Call)(using Context) =
    val currentLabel = variant.fold(trans.site.allVariants.txt()):
      case lila.xiangqi.GameVariant.Xiangqi => trans.site.xiangqi.txt()
      case lila.xiangqi.GameVariant.Jieqi => trans.site.jieqiPickerLabel.txt()
      case lila.xiangqi.GameVariant.Banqi => trans.site.banqiPickerLabel.txt()
      case lila.xiangqi.GameVariant.MiniXiangqi => trans.site.miniXiangqi.txt()
      case lila.xiangqi.GameVariant.Janggi => trans.site.janggi.txt()
      case lila.xiangqi.GameVariant.Jungle => trans.site.jungleChess.txt()
      case lila.xiangqi.GameVariant.Manchu => trans.site.manchu.txt()
      case v => v.name
    div(
      cls := "study-variant-filter",
      attr("data-variant") := variant.fold("all")(_.key),
      attr("data-base-url") := baseUrl.url
    )(
      div(cls := "variant-picker")(
        button(
          `type` := "button",
          cls := "variant-picker__button",
          aria.label := s"${trans.site.variant.txt()}: $currentLabel"
        )(
          span(cls := "variant-picker__label")(
            variant.fold[Frag](iconTag(Icon.StudyBoard))(v =>
              span(dataIcon := Icon(v.symbol), aria.hidden := true)
            ),
            span(currentLabel)
          ),
          span(dataIcon := Icon.DownTriangle, aria.hidden := true)
        )
      )
    )

  def newForm()(using Context) =
    postForm(cls := "new-study", action := routes.Study.create)(
      submitButton(
        cls := "button button-green",
        dataIcon := Icon.PlusButton,
        title := trans.study.createStudy.txt()
      )
    )

  def authLinks(
      activeCls: StudyGroup => AttrPair,
      order: StudyGroup => StudyOrder,
      variant: Option[lila.xiangqi.GameVariant] = None
  )(using Context) =
    frag(
      a(
        activeCls(StudyGroup.mine),
        href := withVariant(routes.Study.mine(order(StudyGroup.mine)), variant)
      )(
        trans.study.myStudies()
      ),
      a(
        activeCls(StudyGroup.mineMember),
        href := withVariant(routes.Study.mineMember(order(StudyGroup.mineMember)), variant)
      )(
        trans.study.studiesIContributeTo()
      ),
      a(
        activeCls(StudyGroup.minePublic),
        href := withVariant(routes.Study.minePublic(order(StudyGroup.minePublic)), variant)
      )(
        trans.study.myPublicStudies()
      ),
      a(
        activeCls(StudyGroup.minePrivate),
        href := withVariant(routes.Study.minePrivate(order(StudyGroup.minePrivate)), variant)
      )(
        trans.study.myPrivateStudies()
      ),
      a(
        activeCls(StudyGroup.mineLikes),
        href := withVariant(routes.Study.mineLikes(order(StudyGroup.mineLikes)), variant)
      )(
        trans.study.myFavoriteStudies()
      )
    )

  def widget(s: Study.WithChaptersAndLiked, tag: Tag = h2)(using ctx: Context) =
    frag(
      a(cls := "overlay", href := routes.Study.show(s.study.id), title := s.study.name),
      canUnfeature.option(unfeatureForm(s)),
      div(cls := "top")(
        div(cls := "study__icon")(
          s.study.flair
            .map(iconFlair)
            .getOrElse(iconTag(Icon.StudyBoard))
        ),
        div(
          tag(cls := "study-name")(s.study.name),
          span(
            (!s.study.isPublic).option(
              frag(
                iconTag(Icon.Padlock)(cls := "private", ariaTitle(trans.study.`private`.txt())),
                " "
              )
            ),
            iconTag(if s.liked then Icon.Heart else Icon.HeartOutline),
            " ",
            s.study.likes.value,
            " • ",
            titleNameOrId(s.study.ownerId),
            " • ",
            momentFromNow(s.study.createdAt)
          )
        )
      ),
      div(cls := "body")(
        ol(cls := "chapters")(
          s.chapters.map: chap =>
            val showBadge = s.hasMixedOrVariantChapters
            li(
              cls := "text",
              dataIcon := (if showBadge then Icon(chap.variant.symbol) else Icon.DiscBigOutline),
              showBadge.option(title := chap.variant.name)
            )(
              if ctx.userId.exists(s.study.isMember) then chap.name
              else removeMultibyteSymbols(chap.name.value)
            )
        ),
        ol(cls := "members")(
          s.study.members.members.values
            .take(Study.previewNbMembers)
            .map: m =>
              li(cls := "text", dataIcon := (if m.canContribute then Icon.RadioTower else Icon.Eye))(
                titleNameOrId(m.id)
              )
            .toList
        )
      )
    )

  private def unfeatureForm(s: Study.WithChaptersAndLiked)(using Translate) =
    postForm(cls := "study-unfeature", action := s"${routes.Study.admin(s.study.id)}?unfeature=1"):
      submitButton(
        cls := "button button-red button-empty yes-no-confirm",
        dataIcon := Icon.Trash,
        title := trans.web.studyUnfeatureTrashStudy.txt()
      )
