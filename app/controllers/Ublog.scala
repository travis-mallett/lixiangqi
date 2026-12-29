package controllers

import scala.annotation.nowarn
import play.api.i18n.Lang
import play.api.mvc.Result
import play.api.libs.json.*

import lila.app.{ *, given }
import scalalib.model.Language
import lila.i18n.{ LangList, LangPicker }
import lila.report.Suspect
import lila.forum.ForumCateg.ublogId
import lila.ublog.ui.UblogPostUi.Discussion
import lila.ublog.{ UblogBlog, UblogPost, UblogByMonth, UblogTranslation }
import lila.core.ublog.{ BlogsBy, QualityFilter }
import lila.core.i18n.toLanguage
import lila.ublog.UblogForm.ModPostData
import lila.common.HTTPRequest

final class Ublog(env: Env) extends LilaController(env) with MobileDisplay:

  import views.ublog.ui.{ editUrlOfPost, urlOfPost, urlOfBlog }
  import scalalib.paginator.Paginator.given

  def index(username: UserStr, page: Int) = Open:
    NotForKids:
      FoundPage(meOrFetch(username)): user =>
        for
          blog <- env.ublog.api.getUserBlog(user)
          posts <- canViewBlogOf(user, blog).so(env.ublog.paginator.byUser(user, true, page))
        yield views.ublog.ui.blogPage(user, blog, posts)

  def apiCarousel = AnonOrScoped():
    given OWrites[UblogPost.PreviewPost] = env.ublog.jsonView.writer(views.ublog.ui.preferredLanguage)
    JsonOk(env.ublog.api.myCarousel)

  // A distinct route also makes probing an older deployment side-effect-free.
  def mobileArticle(id: UblogPostId, language: Option[String]) = Open:
    publicArticle(id): (user, blog, post) =>
      language.fold(Option(UblogTranslation.source(post)))(l =>
        UblogTranslation.select(post, UblogTranslation.normalize(l))
      ) match
        case Some(edition) if edition.isPublished =>
          env.memo.markdown
            .toHtml(s"blog:${post.id}:${edition.language}", edition.markdown, lila.ublog.markdownOptions)
            .flatMap: html =>
              discussionFor(post, user, blog).flatMap: discussion =>
                val page = views.ublog.post.page(
                  user,
                  blog,
                  edition,
                  html,
                  Nil,
                  false,
                  false,
                  false,
                  false,
                  discussion
                )
                displayPage(page, 86400).map(
                  _.withHeaders("Content-Location" -> edition.url.url, "Content-Language" -> edition.language)
                )
        case _ =>
          val page = views.ublog.post.missingEdition(post)
          fuccess(
            NotFound(page.body.fold("")(_.render))
              .as(HTML)
              .withHeaders("X-Mobile-Display" -> "1", "Cache-Control" -> "no-store")
          )

  def mobileView(id: UblogPostId) = Open:
    publicArticle(id): (_, _, post) =>
      val _ = env.ublog.viewCounter(post)
      fuccess(NoContent.withHeaders("Cache-Control" -> "no-store"))

  private def publicArticle(id: UblogPostId)(use: (UserModel, UblogBlog, UblogPost) => Fu[Result])(using
      Context
  ): Fu[Result] =
    val absent = NotFound.withHeaders("X-Mobile-Display" -> "1", "Cache-Control" -> "no-store")
    if !mobileDisplay then fuccess(absent)
    else
      env.ublog.api
        .getPost(id)
        .flatMap:
          case Some(post) if post.live =>
            NotForKidsUnlessOfficial(post.isOfficial):
              WithBlogOf(post.created.by): (user, blog) =>
                if isBlogVisible(user, blog) then use(user, blog, post) else fuccess(absent)
          case _ => fuccess(absent)

  def drafts(username: UserStr, page: Int) = Auth { ctx ?=> me ?=>
    NotForKids:
      WithBlogOf(username, _.draft): (user, blog) =>
        for
          posts <- env.ublog.paginator.byBlog(blog.id, false, page)
          page <- renderPage(views.ublog.ui.drafts(user, blog, posts))
        yield Ok.rendered(page).hasPersonalData
  }

  def post(username: UserStr, slug: String, id: UblogPostId) = Open: ctx ?=>
    Found(env.ublog.api.findViewable(id)): post =>
      if slug == post.slug && post.isUserBlog(username) then handlePost(UblogTranslation.source(post))
      else if urlOfPost(post).url != ctx.req.path then Redirect(urlOfPost(post)).hasPersonalData
      else handlePost(UblogTranslation.source(post))

  def edition(username: UserStr, slug: String, id: UblogPostId, language: String) = Open: ctx ?=>
    Found(env.ublog.api.findViewable(id)): post =>
      val normalized = UblogTranslation.normalize(language)
      val preview = getBool("draft") && post.allows.draft
      UblogTranslation.select(post, normalized, preview) match
        case Some(edition) =>
          if language != normalized || slug != post.slug || !post.isUserBlog(username) || edition.isSource
          then Redirect(edition.url).hasPersonalData
          else handlePost(edition)
        case None =>
          NotForKidsUnlessOfficial(post.isOfficial):
            WithBlogOf(post.created.by): (user, blog) =>
              canViewBlogOf(user, blog).so:
                NotFound.page(views.ublog.post.missingEdition(post)).map(_.hasPersonalData)

  private def handlePost(edition: UblogTranslation.Edition)(using Context) =
    val post = edition.post
    val createdBy = post.created.by
    NotForKidsUnlessOfficial(post.isOfficial):
      WithBlogOf(createdBy): (user, blog) =>
        canViewBlogOf(user, blog).so:
          def editionResponse(result: Result) =
            val response = result.withHeaders("Content-Language" -> edition.language)
            val privateResponse = if !edition.isPublished then response.hasPersonalData else response
            if !blog.listed || !post.visibleByCrawlers || !edition.isPublished || (!post.isOfficial && blog.tier < UblogBlog.Tier.HIGH)
            then privateResponse.withHeaders("X-Robots-Tag" -> "noindex, nofollow")
            else privateResponse
          if HTTPRequest.acceptsMarkdown
          then editionResponse(Ok(views.ublog.post.markdownForAgents(edition)).withHeaders(asMarkdown))
          else
            for
              otherPosts <- env.ublog.api.recommend(UblogBlog.Id.User(user.id), post)
              liked <- ctx.user.so(env.ublog.api.liked(post))
              followed <- ctx.userId.so(env.relation.api.fetchFollows(_, user.id))
              prefFollowable <- ctx.isAuth.so(env.pref.api.followable(user.id))
              blocked <- ctx.userId.so(env.relation.api.fetchBlocks(user.id, _))
              isInCarousel <- isGrantedOpt(_.ModerateBlog)
                .so(env.ublog.api.fetchCarouselFromDb().map(_.has(post.id)))
              discussion <- discussionFor(post, user, blog)
              followable = prefFollowable && !blocked
              html <- env.memo.markdown.toHtml(
                s"blog:${post.id}:${edition.language}",
                edition.markdown,
                lila.ublog.markdownOptions
              )
              viewedPost = env.ublog.viewCounter(post)
              page <- renderPage:
                views.ublog.post.page(
                  user,
                  blog,
                  edition.copy(post = viewedPost),
                  html,
                  otherPosts,
                  liked,
                  followable,
                  followed,
                  isInCarousel,
                  discussion
                )
            yield editionResponse(Ok.rendered(page))

  def editTranslation(id: UblogPostId, language: String) = AuthBody { ctx ?=> me ?=>
    NotForKids:
      Found(env.ublog.api.findEditableByMe(id)): post =>
        if !UblogTranslation.languages.exists(_._1 == language) || language == UblogTranslation.normalize(
            post.language.value
          )
        then notFound
        else
          Ok.page(
            views.ublog.form.translation(post, language, lila.ublog.UblogTranslationForm.edit(post, language))
          ).map(_.hasPersonalData)
  }

  def updateTranslation(id: UblogPostId, language: String) = AuthBody { ctx ?=> me ?=>
    NotForKids:
      Found(env.ublog.api.findEditableByMe(id)): post =>
        if !UblogTranslation.languages.exists(_._1 == language) || language == UblogTranslation.normalize(
            post.language.value
          )
        then notFound
        else
          bindForm(lila.ublog.UblogTranslationForm.edit(post, language))(
            err => BadRequest.page(views.ublog.form.translation(post, language, err)),
            data =>
              env.ublog.api
                .saveTranslation(post, language, data)
                .flatMap: saved =>
                  if saved then
                    logModAction(post, s"translation $language ${data.action}").inject(
                      Redirect(routes.Ublog.editTranslation(post.id, language)).flashSuccess
                    )
                  else
                    Conflict.page(
                      views.ublog.form.translation(
                        post,
                        language,
                        lila.ublog.UblogTranslationForm
                          .edit(post, language)
                          .fill(data)
                          .withGlobalError("ublog:translationConflict")
                      )
                    )
          )
  }

  private def discussionSlug(id: UblogPostId) = lila.core.id.ForumTopicSlug(s"ublog-$id")

  private def discussionExists(id: UblogPostId) =
    env.forum.topicRepo.existsByTree(ublogId, discussionSlug(id))

  private def discussionRedirect(id: UblogPostId) =
    Redirect(routes.ForumTopic.show(ublogId, discussionSlug(id)))

  private def discussionFor(post: UblogPost, user: UserModel, blog: UblogBlog)(using
      Context
  ): Fu[Discussion] =
    if !post.live || !post.discuss.contains(true) || ctx.kid.yes || !isBlogVisible(user, blog) then
      fuccess(Discussion.Disabled)
    else
      discussionExists(post.id).map: exists =>
        if exists then Discussion.Existing
        else if ctx.me.exists(me => me.isBot || me.lame) then Discussion.Disabled
        else Discussion.Start

  private def WithPublicPost(id: UblogPostId)(use: UblogPost => Fu[Result])(using Context): Fu[Result] =
    Found(env.ublog.api.getPost(id)): post =>
      if !post.live then notFound
      else
        WithBlogOf(post.created.by): (user, blog) =>
          if isBlogVisible(user, blog) then use(post) else notFound

  def discuss(id: UblogPostId) = Open:
    NotForKids:
      WithPublicPost(id): post =>
        discussionExists(id).map: exists =>
          if exists then discussionRedirect(id) else Redirect(urlOfPost(post))

  // The forum category/slug index is not unique. Serialize first clicks on the same post.
  private val discussionStarts = scalalib.actor.AsyncActorSequencers[UblogPostId](
    maxSize = Max(8),
    expiration = 1.minute,
    timeout = 10.seconds,
    name = "ublog.discuss",
    lila.mon.asyncActorMonitor.highCardinality
  )

  def createDiscussion(id: UblogPostId) = Auth { ctx ?=> me ?=>
    NotForKids:
      WithPublicPost(id): post =>
        NoLameOrBot:
          if !post.discuss.contains(true) then notFound
          else
            discussionStarts(id):
              discussionExists(id).flatMap: exists =>
                val redirect = discussionRedirect(id)
                if exists then fuccess(redirect)
                else
                  env.forum.topicApi
                    .makeUblogDiscuss(
                      slug = discussionSlug(id),
                      name = post.title,
                      url = routeUrl(urlOfPost(post)),
                      ublogId = id,
                      authorId = post.created.by
                    )
                    .inject(redirect)
  }

  private def WithBlogOf[U: UserIdOf](
      u: U
  )(f: (UserModel, UblogBlog) => Fu[Result])(using Context): Fu[Result] =
    Found(meOrFetch(u)): user =>
      for
        blog <- env.ublog.api.getUserBlog(user)
        res <- f(user, blog)
      yield res

  private def WithBlogOf[U: UserIdOf](u: U, allows: UblogBlog.Allows => Boolean)(
      f: (UserModel, UblogBlog) => Fu[Result]
  )(using
      ctx: Context
  ): Fu[Result] =
    WithBlogOf(u): (user, blog) =>
      if !ctx.me.exists(env.ublog.api.canBlog) then
        Unauthorized.page:
          views.site.message.notYet:
            "Please play a few games and wait 2 days before you can create blog posts."
      else if allows(blog.allows) then f(user, blog)
      else Unauthorized("Not your blog to edit")

  def form(username: UserStr) = Auth { ctx ?=> me ?=>
    NotForKids:
      WithBlogOf(username, _.edit): (user, _) =>
        Ok.page(views.ublog.form.create(user, env.ublog.form.create, anyCaptcha))
  }

  def create(username: UserStr) = AuthBody { ctx ?=> me ?=>
    NotForKids:
      WithBlogOf(username, _.edit): (user, _) =>
        bindForm(env.ublog.form.create)(
          err => BadRequest.page(views.ublog.form.create(user, err, anyCaptcha)),
          data =>
            limit.ublog(me, rateLimited, cost = if me.isVerified then 1 else 3):
              env.ublog.api
                .create(data, user)
                .map: post =>
                  lila.mon.ublog.create(user.id).increment()
                  Redirect(editUrlOfPost(post)).flashSuccess
        )
  }

  def edit(id: UblogPostId) = AuthBody { ctx ?=> me ?=>
    NotForKids:
      FoundPage(env.ublog.api.findEditableByMe(id)): post =>
        views.ublog.form.edit(post, env.ublog.form.edit(post))
      .map(_.hasPersonalData)
  }

  def update(id: UblogPostId) = AuthBody { ctx ?=> me ?=>
    NotForKids:
      Found(env.ublog.api.findEditableByMe(id)): prev =>
        bindForm(env.ublog.form.edit(prev))(
          err => BadRequest.page(views.ublog.form.edit(prev, err)),
          data =>
            env.ublog.api.update(data, prev).flatMap { post =>
              logModAction(post, "edit").inject(Redirect(urlOfPost(post)).flashSuccess)
            }
        )

  }

  def delete(id: UblogPostId) = AuthBody { ctx ?=> me ?=>
    Found(env.ublog.api.findEditableByMe(id)): post =>
      for
        _ <- env.ublog.api.delete(post)
        _ <- logModAction(post, "delete")
      yield Redirect(urlOfBlog(post.blog)).flashSuccess
  }

  private def logModAction(post: UblogPost, action: String, logIncludingMe: Boolean = false)(using
      ctx: Context,
      me: Me
  ): Funit =
    isGrantedOpt(_.ModerateBlog).so:
      (logIncludingMe || !me.is(post.created.by)).so:
        env.user.repo
          .byId(post.created.by)
          .flatMapz: user =>
            env.mod.logApi.blogPostEdit(Suspect(user), post.id, post.title, action)

  def like(id: UblogPostId, v: Boolean) = Auth { ctx ?=> _ ?=>
    NoBot:
      NotForKids:
        env.ublog.api.like(id, v).map(Ok(_))
  }

  def redirect(id: UblogPostId) = Open:
    Found(env.ublog.api.findViewable(id)): post =>
      Redirect(urlOfPost(post)).hasPersonalData

  def modBlog(blogId: String) = SecureBody(_.ModerateBlog) { ctx ?=> me ?=>
    import UblogBlog.Tier
    def tierStr(tier: Tier) = Tier.name(tier).toUpperCase()
    Found(UblogBlog.Id(blogId).so(env.ublog.api.getBlog)): blog =>
      bindForm(lila.ublog.UblogForm.modBlogForm)(
        _ => Redirect(urlOfBlog(blog)).flashFailure,
        (tier, note) =>
          val tierChange = if blog.tier == tier then none else tier.some
          val noteChange = if blog.modNote.exists(_ == note) then none else note.some
          val log = List(
            tierChange.map(t => tierStr(blog.tier) + " -> " + tierStr(t)),
            noteChange.map(_.take(80))
          ).flatten.mkString(" - ")
          for
            user <- env.user.repo.byId(blog.userId).orFail("Missing blog user!").dmap(Suspect.apply)
            _ <- env.ublog.api.modBlog(blog.userId, tierChange, noteChange, me.some)
            _ <- env.mod.logApi.blogEdit(user, log)
          yield Redirect(urlOfBlog(blog)).flashSuccess
      )
  }

  def modShowCarousel = Secure(_.ModerateBlog) { ctx ?=> me ?=>
    env.ublog.api
      .fetchCarouselFromDb()
      .flatMap: carousel =>
        Ok.page(views.ublog.ui.modShowCarousel(carousel, env.ublog.api.carouselSizeSetting.get()))
  }

  def modSetCarouselSize = SecureBody(_.ModerateBlog) { _ ?=> _ ?=>
    bindForm(lila.ublog.UblogForm.carouselSize)(
      _ => Redirect(routes.Ublog.modShowCarousel),
      size =>
        for
          _ <- env.ublog.api.carouselSizeSetting.set(size)
          _ <- env.mod.logApi.setCarouselSize(size)
        yield Redirect(routes.Ublog.modShowCarousel)
    )
  }

  def modPull(postId: UblogPostId) = Secure(_.ModerateBlog) { ctx ?=> me ?=>
    Found(env.ublog.api.getPost(postId)): post =>
      for
        _ <- env.ublog.api.setFeatured(post, ModPostData(featured = false.some))
        _ <- logModAction(post, "pull from carousel")
      yield Redirect(routes.Ublog.modShowCarousel)
  }

  def modPost(postId: UblogPostId) = SecureBody(parse.json)(_.ModerateBlog) { ctx ?=> me ?=>
    Found(env.ublog.api.getPost(postId)): post =>
      ctx.body.body.validate(using ModPostData.reads) match
        case JsError(errors) => fuccess(BadRequest(errors.flatMap(_._2.map(_.message)).mkString(", ")))
        case JsSuccess(data, _) =>
          for
            mod <- env.ublog.api.modPost(post, data)
            featured <- env.ublog.api.setFeatured(post, data)
            carousel <- env.ublog.api.fetchCarouselFromDb()
          yield
            if data.hasUpdates then logModAction(post, data.diff(post))
            Ok.snip(
              views.ublog.post.modTools(
                post.copy(automod = mod.orElse(post.automod), featured = featured.orElse(post.featured)),
                carousel.has(post.id)
              )
            )
  }

  def modAssess(postId: UblogPostId) = Secure(_.ModerateBlog) { ctx ?=> me ?=>
    Found(env.ublog.api.getPost(postId)): post =>
      for
        mod <- env.ublog.api.triggerAutomod(post.copy(automod = none, featured = none))
        _ <- env.ublog.api.setFeatured(post, ModPostData(featured = false.some))
        _ <- logModAction(post, "reassess")
      yield Ok.snip(
        views.ublog.post.modTools(
          post.copy(automod = mod.orElse(post.automod), featured = none),
          isInCarousel = false
        )
      )
  }

  def image(id: UblogPostId) = AuthBody(lila.web.HashedMultiPart(parse)) { ctx ?=> me ?=>
    Found(env.ublog.api.findEditableByMe(id)): post =>
      ctx.body.body
        .file("image")
        .match
          case Some(image) =>
            limit.imageUpload(rateLimited):
              env.ublog.api.image.upload(me, post, image)
          case None =>
            env.ublog.api.image
              .delete(post)
              .flatMap: newPost =>
                logModAction(newPost, "delete image")
        .inject(Redirect(urlOfPost(post)).flashSuccess)
        .recover { case e: Exception =>
          BadRequest(e.getMessage)
        }
  }

  def friends(page: Int) = Auth { _ ?=> me ?=>
    NotForKids:
      Reasonable(page, Max(50)):
        Ok.async:
          env.ublog.paginator.liveByFollowed(me, page).map(views.ublog.ui.friends)
  }

  // Older community links prepended the UI locale to an already filtered archive.
  // Only the inner language selects posts. Preserve the filter and pagination.
  def communityDuplicate(outer: Language, inner: Language, filter: Option[QualityFilter], page: Int) = Anon:
    (LangPicker.byHref(outer), LangPicker.byHref(inner)) match
      case (LangPicker.ByHref.NotFound, _) | (_, LangPicker.ByHref.NotFound) => NotFound
      case (_, LangPicker.ByHref.Redir(lang)) =>
        MovedPermanently(routes.Ublog.communityLang(lila.core.i18n.fixJavaLanguage(lang), filter, page).url)
      case _ => MovedPermanently(routes.Ublog.communityLang(inner, filter, page).url)

  def communityLang(language: Language, filterOpt: Option[QualityFilter], page: Int = 1) = Open:
    import LangPicker.ByHref
    LangPicker.byHref(language) match
      case ByHref.NotFound => Redirect(routes.Ublog.communityAll(filterOpt, page))
      case ByHref.Redir(lang) =>
        Redirect(routes.Ublog.communityLang(lila.core.i18n.fixJavaLanguage(lang), filterOpt, page))
      case ByHref.Found(lang) =>
        if ctx.isAuth then communityIndex(lang.some, filterOpt, page)
        else communityIndex(lang.some, filterOpt, page)(using ctx.withLang(lang))

  def official(page: Int) = Open(officialIndex(page))

  def officialLang(language: Language, page: Int) =
    LangPage(routes.Ublog.official())(officialIndex(page))(language)

  private def officialIndex(page: Int)(using Context) =
    Reasonable(page, Max(200)):
      if !mobileDisplay then pageHit
      publicListing(page, env.ublog.paginator.official(page)): posts =>
        displayPage(views.ublog.ui.official(posts), if page == 1 then 300 else 86400)

  private def publicListing(page: Int, result: Fu[scalalib.paginator.Paginator[UblogPost.PreviewPost]])(
      render: scalalib.paginator.Paginator[UblogPost.PreviewPost] => Fu[Result]
  )(using Context): Fu[Result] = result.flatMap: posts =>
    if missingPage(page, posts) then notFound else render(posts)

  def officialAtom = Anon:
    env.ublog.paginator
      .official(1)
      .map: posts =>
        Ok.atomFeed(views.ublog.ui.atom.official(posts.currentPageResults))

  def communityAll(filterOpt: Option[QualityFilter], page: Int) = Open:
    communityIndex(none, filterOpt, page)

  private def communityIndex(l: Option[Lang], filterOpt: Option[QualityFilter], page: Int)(using Context) =
    NotForKids:
      Reasonable(page, Max(200)):
        if !mobileDisplay then pageHit
        val language = l.map(toLanguage)
        val filter = updateFilter(filterOpt)
        publicListing(page, env.ublog.paginator.liveByCommunity(language, filter, page)): posts =>
          displayPage(views.ublog.community(language, filter, posts), if page == 1 then 300 else 86400)

  def communityAtom(language: Language) = Anon:
    val found: Option[Lang] = LangList.popularNoRegion.find(l => toLanguage(l) == language)
    env.ublog.paginator
      .liveByCommunity(found.map(toLanguage), QualityFilter.best, page = 1)
      .map: posts =>
        Ok.atomFeed(views.ublog.ui.atom.community(language, posts.currentPageResults))

  def liked(page: Int) = Auth { ctx ?=> me ?=>
    NotForKids:
      Reasonable(page, Max(50)):
        Ok.async:
          env.ublog.paginator.liveByLiked(page).map(views.ublog.ui.liked)
  }

  def topics = Open:
    NotForKids:
      Ok.async:
        env.ublog.topic.withPosts.map(views.ublog.ui.topics)

  def topic(str: String, filterOpt: Option[QualityFilter], by: BlogsBy, page: Int) = Open:
    NotForKids:
      Reasonable(page, Max(50)):
        Found(lila.ublog.UblogTopic.fromUrl(str)): top =>
          val filter = updateFilter(filterOpt)
          publicListing(page, env.ublog.paginator.liveByTopic(top, filter, by, page)): posts =>
            Ok.page(views.ublog.ui.topic(top, filter, by, posts))

  def thisMonth(filter: Option[QualityFilter], by: BlogsBy, page: Int) =
    val now = nowInstant.date
    byMonth(now.getYear(), now.getMonth().getValue(), filter, by, page)

  def byMonth(year: Int, month: Int, filterOpt: Option[QualityFilter], by: BlogsBy, page: Int) = Open: ctx ?=>
    NotForKids:
      Reasonable(page, Max(50)):
        Found(UblogByMonth.readYearMonth(year, month)): yearMonth =>
          val filter = updateFilter(filterOpt)
          publicListing(page, env.ublog.paginator.liveByMonth(yearMonth, filter, by, page)): posts =>
            Ok.page(views.ublog.ui.month(yearMonth, filter, by, posts))

  def userAtom(username: UserStr) = Anon:
    Found(env.user.repo.enabledById(username)): user =>
      for
        blog <- env.ublog.api.getUserBlog(user)
        posts <- isBlogVisible(user, blog).so(env.ublog.paginator.byUser(user, true, 1))
      yield Ok.atomFeed(views.ublog.ui.atom.user(user, posts.currentPageResults))

  def historicalBlogPost(id: String, @nowarn slug: String) = Open:
    Found(env.ublog.api.getByPrismicId(id)): post =>
      if post.live then Redirect(routes.Ublog.post(UserName.lichess, post.slug, post.id), MOVED_PERMANENTLY)
      else if post.canView then Redirect(urlOfPost(post)).hasPersonalData
      else notFound

  def search(text: String, by: BlogsBy, page: Int) = Open: ctx ?=>
    val queryText = text.take(100).trim
    NotForKids:
      for
        posts <- env.ublog.search.fetchResults(queryText, by, page)
        page <- renderPage(views.ublog.ui.search(queryText, by, posts.some))
      yield Ok.rendered(page)

  private def isBlogVisible(user: UserModel, blog: UblogBlog) = user.enabled.yes && blog.visible

  private def NotForKidsUnlessOfficial(official: Boolean)(f: => Fu[Result])(using Context): Fu[Result] =
    if official then f else NotForKids(f)

  private def canViewBlogOf(user: UserModel, blog: UblogBlog)(using ctx: Context) =
    ctx.is(user) || isGrantedOpt(_.ModerateBlog) || isBlogVisible(user, blog)

  private def updateFilter(filterOpt: Option[QualityFilter])(using ctx: Context): QualityFilter =
    for
      filter <- filterOpt
      if filter != ctx.pref.blogFilter
      me <- ctx.me
    do env.pref.api.setPref(me, _.copy(blogFilter = filter))
    filterOpt | ctx.pref.blogFilter
