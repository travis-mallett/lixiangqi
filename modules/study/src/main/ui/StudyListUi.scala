package lila.study
package ui

import play.api.data.Form
import scalalib.paginator.Paginator

import lila.core.study.StudyOrder
import lila.study.Study.WithChaptersAndLiked
import lila.ui.*

import ScalatagsTemplate.{ *, given }

final class StudyListUi(helpers: Helpers, bits: StudyBits):
  import helpers.{ *, given }
  import trans.study as trs

  def all(
      pag: Paginator[WithChaptersAndLiked],
      order: StudyOrder,
      variant: Option[lila.xiangqi.GameVariant] = None
  )(using Context) =
    val listPage = page(
      title = trs.allStudies.txt(),
      active = StudyGroup.all,
      order = order,
      pag = pag,
      searchFilter = "",
      url = o =>
        if o == StudyOrder.hot then Call("GET", langHref(routes.Study.allDefault()))
        else routes.Study.all(o),
      variant = variant
    )
    if order == StudyOrder.hot then
      listPage
        .copy(primaryText = List(trs.allStudies))
        .graph(
          trs.allStudies.txt(),
          trans.site.publicStudiesDescription.txt(),
          routeUrl(routes.Study.allDefault(pag.currentPage))
        )
        .hrefLangs(LangPath(bits.withVariant(routes.Study.allDefault(pag.currentPage), variant)))
    else
      listPage.canonical(
        Url(netBaseUrl.value + bits.withVariant(routes.Study.all(order, pag.currentPage), variant))
      )

  def byOwner(
      pag: Paginator[WithChaptersAndLiked],
      order: StudyOrder,
      owner: User,
      variant: Option[lila.xiangqi.GameVariant] = None
  )(using Context) =
    page(
      title = trs.studiesCreatedByX.txt(owner.titleUsername),
      active = StudyGroup.byOwner,
      order = order,
      pag = pag,
      searchFilter = s"owner:${owner.username}",
      url = routes.Study.byOwner(owner.username, _),
      variant = variant
    )

  def mine(
      pag: Paginator[WithChaptersAndLiked],
      order: StudyOrder,
      topics: StudyTopics,
      variant: Option[lila.xiangqi.GameVariant] = None
  )(using
      ctx: Context,
      me: Me
  ) =
    page(
      title = trs.myStudies.txt(),
      active = StudyGroup.mine,
      order = order,
      pag = pag,
      searchFilter = s"owner:${me.username}",
      url = routes.Study.mine(_),
      topics = topics.some,
      variant = variant
    )

  def mineLikes(
      pag: Paginator[WithChaptersAndLiked],
      order: StudyOrder,
      variant: Option[lila.xiangqi.GameVariant] = None
  )(using Context) =
    page(
      title = trs.myFavoriteStudies.txt(),
      active = StudyGroup.mineLikes,
      order = order,
      pag = pag,
      searchFilter = "",
      url = routes.Study.mineLikes(_),
      variant = variant
    )

  def mineMember(
      pag: Paginator[WithChaptersAndLiked],
      order: StudyOrder,
      topics: StudyTopics,
      variant: Option[lila.xiangqi.GameVariant] = None
  )(using
      ctx: Context,
      me: Me
  ) =
    page(
      title = trs.studiesIContributeTo.txt(),
      active = StudyGroup.mineMember,
      order = order,
      pag = pag,
      searchFilter = s"member:${me.username}",
      url = routes.Study.mineMember(_),
      topics = topics.some,
      variant = variant
    )

  def minePublic(
      pag: Paginator[WithChaptersAndLiked],
      order: StudyOrder,
      variant: Option[lila.xiangqi.GameVariant] = None
  )(using Context)(using me: Me) =
    page(
      title = trs.myPublicStudies.txt(),
      active = StudyGroup.minePublic,
      order = order,
      pag = pag,
      searchFilter = s"owner:${me.username}",
      url = routes.Study.minePublic(_),
      variant = variant
    )

  def minePrivate(
      pag: Paginator[WithChaptersAndLiked],
      order: StudyOrder,
      variant: Option[lila.xiangqi.GameVariant] = None
  )(using Context)(using me: Me) =
    page(
      title = trs.myPrivateStudies.txt(),
      active = StudyGroup.minePrivate,
      order = order,
      pag = pag,
      searchFilter = s"owner:${me.username}",
      url = routes.Study.minePrivate(_),
      variant = variant
    )

  def search(
      pag: Paginator[WithChaptersAndLiked],
      order: StudyOrder,
      text: String,
      variant: Option[lila.xiangqi.GameVariant] = None
  )(using Context) =
    val baseUrl = routes.Study.search(text, 1, order.some)
    Page(text)
      .flag(_.noRobots)
      .css("analyse.study.index")
      .js(infiniteScrollEsmInit)
      .js(Esm("analyse.study.index")):
        main(cls := "page-menu")(
          menu(StudyGroup.search, Some(order), variant = variant),
          div(cls := "page-menu__content study-index box")(
            div(cls := "box__top")(
              searchForm(trans.search.search.txt(), text, order, variant),
              bits.variantFilter(variant, baseUrl),
              bits.orderSelect(
                order,
                StudyGroup.search,
                url = o => routes.Study.search(text, 1, o.some),
                variant = variant
              ),
              bits.newForm()
            ),
            paginate(pag, bits.withVariant(baseUrl, variant))
          )
        )

  private def page(
      title: String,
      active: StudyGroup,
      order: StudyOrder,
      pag: Paginator[WithChaptersAndLiked],
      url: StudyOrder => Call,
      searchFilter: String,
      topics: Option[StudyTopics] = None,
      variant: Option[lila.xiangqi.GameVariant]
  )(using Context): Page =
    val baseUrl = url(order)
    Page(title)
      .css("analyse.study.index")
      .js(infiniteScrollEsmInit)
      .js(Esm("analyse.study.index")):
        main(cls := "page-menu")(
          menu(active, Some(order), topics.so(_.value), variant = variant),
          div(cls := "page-menu__content study-index box")(
            div(cls := "box__top")(
              h1(cls := "study-index__title")(title),
              searchForm(title, s"$searchFilter${searchFilter.nonEmpty.so(" ")}", order, variant),
              bits.variantFilter(variant, baseUrl),
              bits.orderSelect(order, active, url, variant),
              bits.newForm()
            ),
            topics.map: ts =>
              div(cls := "box__pad")(topic.topicsList(ts, StudyOrder.mine)),
            paginate(pag, bits.withVariant(baseUrl, variant))
          )
        )

  private def paginate(pager: Paginator[WithChaptersAndLiked], url: String)(using Context) =
    if pager.currentPageResults.isEmpty then
      div(cls := "nostudies")(
        iconTag(Icon.StudyBoard),
        p(trs.noneYet())
      )
    else
      div(cls := "studies list infinite-scroll")(
        pager.currentPageResults.map { s =>
          div(cls := "study paginated")(bits.widget(s))
        },
        pagerNext(pager, np => addQueryParam(url, "page", np.toString))
      )

  def menu(
      active: StudyGroup,
      order: Option[StudyOrder],
      topics: List[StudyTopic] = Nil,
      infoActive: Boolean = false,
      variant: Option[lila.xiangqi.GameVariant] = None
  )(using
      ctx: Context
  ) =
    def defaultOrder(group: StudyGroup): Option[StudyOrder] =
      if group == StudyGroup.search || group == StudyGroup.staffPicks then None
      else if group.isTopic then Some(StudyOrder.mine)
      else if group.isPersonal then Some(StudyOrder.updated)
      else Some(StudyOrder.hot)
    def newOrder(newGroup: StudyGroup): StudyOrder =
      (if defaultOrder(active).forall(order.contains) then defaultOrder(newGroup) else order)
        .getOrElse(Orders.default)
    def activeCls(group: StudyGroup) = cls := (
      !infoActive &&
        (group match
          case StudyGroup.topic(None) => active.isTopic
          case _ => group == active)
    ).option("active")
    lila.ui.bits.pageMenuSubnav(
      a(
        activeCls(StudyGroup.all),
        href := bits.withVariant(routes.Study.all(newOrder(StudyGroup.all)), variant)
      )(trs.allStudies()),
      ctx.isAuth.option(bits.authLinks(activeCls, newOrder, variant)),
      a(activeCls(StudyGroup.topic(None)), href := routes.Study.topics)(trs.topics()),
      topics.map: topic =>
        val group = StudyGroup.topic(topic.some)
        a(
          activeCls(group),
          href := bits.withVariant(routes.Study.byTopic(topic.value, newOrder(group)), variant)
        )(
          topic.value
        )
      ,
      a(activeCls(StudyGroup.staffPicks), href := routes.Study.staffPicks)(trans.web.studyStaffPicks.txt()),
      a(
        cls := infoActive.option("active"),
        dataIcon := Icon.InfoCircle,
        href := routes.Study.whatAreStudies
      )(trs.whatAreStudies())
    )

  def searchForm(
      placeholder: String,
      value: String,
      order: StudyOrder,
      variant: Option[lila.xiangqi.GameVariant] = None
  ) =
    form(cls := "search", action := routes.Study.search(), method := "get")(
      form3.hidden("order", order.key),
      variant.map(v => form3.hidden("variant", v.key)),
      input(
        name := "q",
        aria.label := placeholder,
        st.placeholder := placeholder,
        st.value := value,
        enterkeyhint := "search"
      ),
      submitButton(cls := "button", dataIcon := Icon.Search)
    )

  object topic:

    def topicsList(topics: StudyTopics, order: StudyOrder = Orders.default) =
      div(cls := "topic-list")(
        topics.value.map: t =>
          a(href := routes.Study.byTopic(t.value, order))(t.value)
      )

    def index(popular: StudyTopics, mine: Option[StudyTopics], myForm: Option[Form[?]])(using Context) =
      Page(trans.study.topics.txt())
        .css("analyse.study.index", "bits.form3", "bits.tagify")
        .js(Esm("analyse.study.topic.form")):
          main(cls := "page-menu")(
            menu(StudyGroup.topic(None), Some(StudyOrder.mine), mine.so(_.value)),
            main(cls := "page-menu__content study-topics box box-pad")(
              h1(cls := "box__top")(trans.study.topics()),
              myForm.map { form =>
                frag(
                  h2(trans.study.myTopics()),
                  postForm(cls := "form3", action := routes.Study.topics)(
                    form3.textarea(form("topics"))(rows := 10, attrData("max") := StudyTopics.userMax),
                    form3.submit(trans.site.save())
                  )
                )
              },
              h2(trans.study.popularTopics()),
              topicsList(popular)
            )
          )

    def show(
        topic: StudyTopic,
        pag: Paginator[WithChaptersAndLiked],
        order: StudyOrder,
        myTopics: Option[StudyTopics],
        variant: Option[lila.xiangqi.GameVariant] = None
    )(using Context) =
      val active = StudyGroup.topic(topic.some)
      val url = (o: StudyOrder) => routes.Study.byTopic(topic.value, o)
      val baseUrl = url(order)
      Page(topic.value)
        .css("analyse.study.index")
        .js(infiniteScrollEsmInit)
        .js(Esm("analyse.study.index")):
          main(cls := "page-menu")(
            menu(active, Some(order), myTopics.so(_.value), variant = variant),
            div(cls := "page-menu__content study-index box")(
              boxTop(
                h1(topic.value),
                bits.variantFilter(variant, baseUrl),
                bits.orderSelect(order, active, url, variant),
                bits.newForm()
              ),
              myTopics.ifTrue(order == StudyOrder.mine).map { ts =>
                div(cls := "box__pad")(
                  topicsList(ts, StudyOrder.mine)
                )
              },
              paginate(pag, bits.withVariant(baseUrl, variant))
            )
          )
