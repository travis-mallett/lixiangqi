package lila.ublog

import reactivemongo.pekkostream.{ PekkoStreamCursor, cursorProducer }
import reactivemongo.api.*
import reactivemongo.api.bson.{ BSONDocument, BSONValue, BSONNull, BSONString }

import lila.core.shutup.ShutupApi
import lila.core.timeline as tl
import lila.core.LightUser
import lila.db.dsl.{ *, given }
import lila.memo.PicfitApi
import lila.memo.CacheApi.buildAsyncTimeout
import lila.core.ublog.{ BlogsBy, Quality }
import lila.core.timeline.{ Propagate, UblogPostLike }
import lila.common.LilaFuture.delay
import lila.core.user.KidMode

final class UblogApi(
    colls: UblogColls,
    userRepo: lila.core.user.UserRepo,
    userApi: lila.core.user.UserApi,
    picfitApi: PicfitApi,
    shutupApi: ShutupApi,
    irc: lila.core.irc.IrcApi,
    ublogAutomod: UblogAutomod,
    settingStore: lila.memo.SettingStore.Builder,
    cacheApi: lila.memo.CacheApi
)(using Executor, Scheduler)
    extends lila.core.ublog.UblogApi:

  import UblogBsonHandlers.{ *, given }
  import UblogBlog.Tier
  import UblogAutomod.Assessment

  val carouselSizeSetting =
    settingStore[Int]("carouselSize", default = 9, text = "Homepage blog carousel size".some)

  private val sitemapCache = cacheApi.unit[List[UblogPost.PreviewPost]]("ublog.sitemap"):
    _.expireAfterWrite(30.seconds).buildAsyncTimeout(): _ =>
      aggregateVisiblePosts($doc("official" -> true), 0, UblogSitemap.maxPosts + 1)

  def sitemapEntries: Fu[List[lila.common.Sitemap.Entry]] =
    sitemapCache.get({}).map(UblogSitemap.entries)

  private val carouselCache = cacheApi.unit[List[UblogPost.PreviewPost]]("ublog.carousel"):
    _.refreshAfterWrite(10.seconds).buildAsyncTimeout(): _ =>
      fetchCarouselFromDb().map(_.ordered.take(9))

  def myCarousel(using kid: KidMode) =
    for posts <- carouselCache.get({})
    yield posts.filter(_.isOfficial || kid.no)

  def create(data: UblogForm.UblogPostData, author: User): Fu[UblogPost] =
    val post = data.create(author)
    for
      _ <- colls.post.insert.one(bsonWriteObjTry[UblogPost](post).get ++ $doc("likers" -> List(author.id)))
      _ <- picfitApi.addRef(post.markdown, s"ublog:${post.id}", routes.Ublog.redirect(post.id).url.some)
    yield post

  def getByPrismicId(id: String): Fu[Option[UblogPost]] = colls.post.one[UblogPost]($doc("prismicId" -> id))

  def update(data: UblogForm.UblogPostData, prev: UblogPost)(using me: Me): Fu[UblogPost] = for
    _ <- fuccess(()).map: _ =>
      require(prev.allows.edit, "Only an authorized editor can update a post")
      require(data.canUpdateOfficial(prev), "Official publication permission required")
    author <- userApi.byId(prev.created.by).map(_ | me.value)
    blog <- getUserBlog(author, insertMissing = true)
    post = data.update(me.value, prev)
    isFirstPublish = prev.lived.isEmpty && post.live
    _ <- colls.post.update.one($id(prev.id), sourceUpdate(post))
    _ <- picfitApi.addRef(post.markdown, s"ublog:${post.id}", routes.Ublog.redirect(post.id).url.some)
    _ = if isFirstPublish then onFirstPublish(author.light, blog, post)
  yield
    triggerAutomod(post).foreach: res =>
      if isFirstPublish && blog.visible
      then sendPostToZulip(author.light, post, blog, res)
    post

  def saveTranslation(prev: UblogPost, language: String, data: UblogTranslationForm.Data)(using
      me: Me
  ): Fu[Boolean] =
    require(prev.allows.edit, "Only an authorized editor can translate a post")
    require(UblogTranslation.languages.exists(_._1 == language))
    require(language != UblogTranslation.normalize(prev.language.value))
    require(data.sourceRevision == UblogTranslation.sourceRevision(prev))
    require(data.version == UblogTranslationForm.version(prev, language))
    require(data.action != "publish" || (data.reviewed && (!prev.isOfficial || prev.canSetOfficial)))
    val existing = prev.translations
      .find(_.language == language)
      .getOrElse(UblogTranslation(language, None, None))
    val recorded = UblogPost.Recorded(me.userId, nowInstant)
    val revision = UblogTranslation.Revision(
      data.title,
      data.intro,
      data.markdown,
      data.imageAlt,
      data.imageCredit,
      data.sourceRevision,
      data.translator,
      recorded,
      Option.when(data.action == "publish")(me.username.value),
      Option.when(data.action == "publish")(recorded),
      Option.when(data.action == "publish")(existing.published.flatMap(_.publishedAt).getOrElse(recorded.at))
    )
    val translation = data.action match
      case "publish" => existing.copy(draft = None, published = Some(revision))
      case "unpublish" => existing.copy(draft = Some(revision), published = None)
      case _ => existing.copy(draft = Some(revision))
    val translations = prev.translations.filterNot(_.language == language) :+ translation
    for
      result <- colls.post.update.one(
        $id(prev.id) ++ translationSnapshot(prev) ++ $doc(
          "title" -> prev.title,
          "intro" -> prev.intro,
          "markdown" -> prev.markdown,
          "language" -> prev.language,
          "image.id" -> prev.image.map(_.id.value).fold[BSONValue](BSONNull)(BSONString(_)),
          "image.alt" -> prev.image.flatMap(_.alt).fold[BSONValue](BSONNull)(BSONString(_)),
          "image.credit" -> prev.image.flatMap(_.credit).fold[BSONValue](BSONNull)(BSONString(_))
        ),
        $set("translations" -> translations)
      )
      _ <- (result.n == 1).so:
        for
          _ <- picfitApi.addRef(data.markdown, s"ublog:${prev.id}", routes.Ublog.redirect(prev.id).url.some)
          _ <- (data.action == "publish").so:
            shutupApi.publicText(
              prev.created.by,
              s"${data.title} ${data.intro} ${data.markdown}",
              lila.core.chat.PublicSource.Ublog(prev.id)
            )
          _ = if data.action == "publish" then triggerAutomod(prev.copy(translations = translations))
        yield ()
    yield result.n == 1

  // Compare fields, not embedded-document byte order: migration tools and BSON
  // macros can serialize the same revision with different field ordering.
  private def translationSnapshot(post: UblogPost): Bdoc =
    def revision(prefix: String, value: Option[UblogTranslation.Revision]): Bdoc = value.fold(
      $doc(prefix -> BSONNull)
    ): r =>
      $doc(
        bsonWriteObjTry(r).get.elements
          .filterNot(_.name == "searchCjk")
          .flatMap: e =>
            e.value match
              case doc: BSONDocument => doc.elements.map(f => s"$prefix.${e.name}.${f.name}" -> f.value)
              case value => List(s"$prefix.${e.name}" -> value)
      )
    val entries = post.translations.map: t =>
      $doc(
        "$elemMatch" -> ($doc("language" -> t.language) ++ revision("draft", t.draft) ++ revision(
          "published",
          t.published
        ))
      )
    $doc(
      "translations" -> ($doc("$size" -> entries.size) ++
        (if entries.isEmpty then $doc() else $doc("$all" -> entries)))
    )

  private def onFirstPublish(author: LightUser, blog: UblogBlog, post: UblogPost) =
    lila.common.Bus.pub(UblogPost.Create(post))
    if blog.visible then
      lila.common.Bus.pub:
        tl.Propagate(tl.UblogPost(author.id, post.id, post.slug, post.title))
          .toFollowersOf(post.created.by)
      shutupApi.publicText(author.id, post.allText, lila.core.chat.PublicSource.Ublog(post.id))

  def getUserBlogOption(user: User): Fu[Option[UblogBlog]] =
    getBlog(UblogBlog.Id.User(user.id))

  def isHiddenWithPosts(user: User): Fu[Boolean] =
    getUserBlogOption(user).flatMapz: blog =>
      blog.visible.not.so:
        colls.post.exists($doc("blog" -> blog.id, "live" -> true))

  def getUserBlog(user: User, insertMissing: Boolean = false): Fu[UblogBlog] =
    getUserBlogOption(user).getOrElse:
      if insertMissing then
        val blog = UblogBlog.make(user)
        for _ <- colls.blog.insert.one(blog).void yield blog
      else fuccess(UblogBlog.make(user))

  def getBlog(id: UblogBlog.Id): Fu[Option[UblogBlog]] = colls.blog.byId[UblogBlog](id.full)

  def getPost(id: UblogPostId): Fu[Option[UblogPost]] = colls.post.byIdProj[UblogPost](id, postProjection)

  def findViewable(id: UblogPostId)(using Option[Me]): Fu[Option[UblogPost]] =
    getPost(id).dmap(_.filter(_.canView))

  /** Readers of direct links may access unlisted blogs. Never include unpublished articles, hidden blogs,
    * deleted authors or draft translations in a saved preview.
    */
  def publishedPreviews(ids: List[UblogPostId])(using kid: KidMode): Fu[List[UblogPost.PreviewPost]] =
    ids.nonEmpty.so:
      colls.post
        .aggregateList(ids.size): framework =>
          import framework.*
          Match($inIds(ids) ++ $doc("live" -> true) ++ kid.yes.so($doc("official" -> true))) ->
            visiblePreviewStages(colls.post, framework, Tier.UNLISTED)
        .map(_.flatMap(_.asOpt[UblogPost.PreviewPost]))

  def findEditableByMe(id: UblogPostId)(using me: Me): Fu[Option[UblogPost]] =
    colls.post
      .byIdProj[UblogPost](id, postProjection)
      .dmap:
        _.filter(_.allows.edit)

  def latestPosts(blogId: UblogBlog.Id, nb: Int): Fu[List[UblogPost.PreviewPost]] =
    colls.post
      .find($doc("blog" -> blogId, "live" -> true), previewPostProjection.some)
      .sort(userLiveSort)
      .cursor[UblogPost.PreviewPost](ReadPref.sec)
      .list(nb)

  def userBlogPreviewFor(user: User, nb: Int)(using me: Option[Me]): Fu[Option[UblogPost.BlogPreview]] =
    val blogId = UblogBlog.Id.User(user.id)
    val canView = fuccess(me.exists(_.is(user))) >>|
      colls.blog.secondary
        .primitiveOne[Tier]($id(blogId.full), "tier")
        .dmap(_.exists(_ > Tier.HIDDEN))
    canView.flatMapz { blogPreview(blogId, nb).dmap(some) }

  def blogPreview(blogId: UblogBlog.Id, nb: Int): Fu[UblogPost.BlogPreview] =
    colls.post.secondary
      .countSel($doc("blog" -> blogId, "live" -> true))
      .zip(latestPosts(blogId, nb))
      .map((UblogPost.BlogPreview.apply).tupled)

  def fetchCarouselFromDb(): Fu[UblogPost.CarouselPosts] =
    for
      pinned <- colls.post
        .find($doc("live" -> true, "featured.until" -> $gte(nowInstant)), previewPostProjection.some)
        .sort($doc("featured.until" -> -1))
        .cursor[UblogPost.PreviewPost](ReadPref.sec)
        .list(carouselSizeSetting.get())

      queue <- colls.post
        .find(
          $doc("live" -> true, "featured.at" -> $gte(nowInstant.minusMonths(1))),
          previewPostProjection.some
        )
        .sort($doc("featured.at" -> -1))
        .cursor[UblogPost.PreviewPost](ReadPref.sec)
        .list(carouselSizeSetting.get() - pinned.size)
    yield UblogPost.CarouselPosts(pinned, queue)

  def recommend(blog: UblogBlog.Id, post: UblogPost)(using
      kid: KidMode,
      me: Option[MyId]
  ): Fu[List[UblogPost.PreviewPost]] =
    val postFilter = me.so: myId =>
      $nor(likedBdoc(myId), authoredBdoc(myId))
    for
      sameAuthor <- colls.post
        .find(
          $doc(
            "blog" -> blog,
            "live" -> true,
            "_id".$ne(post.id),
            "automod.evergreen".$ne(false)
          ) ++ postFilter,
          previewPostProjection.some
        )
        .sort($doc("lived.at" -> -1))
        .cursor[UblogPost.PreviewPost](ReadPref.sec)
        .list(3)
      similarIds = post.similar.so(_.filterNot(s => s.count < 4 || sameAuthor.exists(_.id == s.id)).map(_.id))
      similar <- colls.post
        .find(
          $inIds(similarIds) ++ $doc("live" -> true, "automod.evergreen".$ne(false)) ++ postFilter,
          previewPostProjection.some
        )
        .cursor[UblogPost.PreviewPost](ReadPref.sec)
        .list(9)
      mix = (similar ++ sameAuthor).filter(_.isOfficial || kid.no)
    yield scala.util.Random.shuffle(mix).take(6)

  private def sendPostToZulip(
      user: LightUser,
      post: UblogPost,
      blog: UblogBlog,
      assessment: Option[UblogAutomod.Assessment]
  ): Funit =
    val source =
      if blog.tier == UblogBlog.Tier.UNLISTED then "unlisted tier"
      else assessment.fold("unknown")(_.quality.name) + " quality"
    val emdashes = post.markdown.value.count(_ == '—')
    val automodNotes = assessment.map: r =>
      ~r.flagged.map("Flagged: " + _ + "\n") +
        ~r.commercial.map("Commercial: " + _ + "\n") +
        emdashes.match
          case 0 => ""
          case 1 => s"#### 1 emdash found\n"
          case n => s"#### $n emdashes found\n"
    irc.ublogPost(
      user,
      id = post.id,
      slug = post.slug,
      title = post.title,
      intro = post.intro,
      topic = s"$source new posts",
      automodNotes
    )

  def triggerAutomod(post: UblogPost): Fu[Option[UblogAutomod.Assessment]] =
    val retries = 1 // 30s, 1m, 2m, 4m, 8m
    def attempt(n: Int): Fu[Option[UblogAutomod.Assessment]] =
      ublogAutomod(post, n * 0.1)
        .flatMapz: llm =>
          val result = post.automod.foldLeft(llm): (llm, prev) =>
            prev.updateByLLM(llm)
          // An assessment must not overwrite a moderator's decision or assess an
          // edition that another editor has replaced while the request was running.
          for write <- colls.post.updateField(
              $id(post.id) ++ translationSnapshot(post) ++ automodSelector(post),
              "automod",
              result
            )
          yield Option.when(write.n == 1)(result)
        .recoverWith: e =>
          if n < retries then delay((30 * math.pow(2, n).toInt).seconds)(attempt(n + 1))
          else
            lila.log.system.warn(s"ublog automod ${post.id} failed after $retries retry attempts", e)
            fuccess(none)
    attempt(0)

  def liveLightsByIds(ids: List[UblogPostId]): Fu[List[UblogPost.LightPost]] =
    colls.post
      .find($inIds(ids) ++ $doc("live" -> true), lightPostProjection.some)
      .cursor[UblogPost.LightPost]()
      .list(30)

  def delete(post: UblogPost): Funit = for
    _ <- colls.post.delete.one($id(post.id))
    _ <- image.deleteAll(post)
  yield ()

  private def setTierIfBlogExists(blog: UblogBlog.Id, tier: Tier): Funit = for
    _ <- colls.blog.updateField($id(blog), "tier", tier)
    _ <- onTierChange(blog, tier)
  yield ()

  def onAccountClose(user: User) = setTierIfBlogExists(UblogBlog.Id.User(user.id), Tier.HIDDEN)

  private[ublog] def resetDefaultTier(user: User) =
    getUserBlogOption(user).flatMapz: blog =>
      setTierIfBlogExists(UblogBlog.Id.User(user.id), blog.modTier | Tier.default(user))

  def onAccountDelete(user: User) = for
    _ <- colls.blog.delete.one($id(UblogBlog.Id.User(user.id)))
    _ <- colls.post.delete.one($doc("blog" -> UblogBlog.Id.User(user.id)))
  yield ()

  def postCursor(user: User): PekkoStreamCursor[UblogPost] =
    colls.post.find(authoredBdoc(user.id)).cursor[UblogPost](ReadPref.sec)

  def authoredBdoc(userId: UserId): Bdoc = $doc("blog" -> s"user:${userId}")

  def likedBdoc(userId: UserId): Bdoc = $doc("likers" -> userId)

  def liked(post: UblogPost)(user: User): Fu[Boolean] =
    colls.post.exists($id(post.id) ++ likedBdoc(user.id))

  def like(postId: UblogPostId, v: Boolean)(using me: Me): Fu[UblogPost.Likes] = for
    res <- colls.post.update.one($id(postId), $addOrPull("likers", me.userId, v))
    aggResult <- colls.post.aggregateOne(): framework =>
      import framework.*
      Match($id(postId)) -> List(
        PipelineOperator(
          $lookup.simple(from = colls.blog, as = "blog", local = "blog", foreign = "_id")
        ),
        UnwindField("blog"),
        Project($doc("tier" -> "$blog.tier", "likes" -> $doc("$size" -> "$likers"), "title" -> true))
      )
    found =
      for
        doc <- aggResult
        id <- doc.getAsOpt[UblogPostId]("_id")
        likes <- doc.getAsOpt[UblogPost.Likes]("likes")
        tier <- doc.getAsOpt[Tier]("tier")
        title <- doc.string("title")
      yield (id, likes, tier, title)
    likes <- found match
      case None => fuccess(UblogPost.Likes(0))
      case Some(id, likes, tier, title) =>
        for
          _ <- colls.post.updateField($id(postId), "likes", likes)
          _ =
            if res.nModified > 0 && v && tier > Tier.HIDDEN
            then lila.common.Bus.pub(Propagate(UblogPostLike(me, id, title)).toFollowersOf(me))
        yield likes
  yield likes

  def modBlog(blogger: UserId, tier: Option[Tier], note: Option[String], mod: Option[Me] = None): Funit =
    val setFields = tier.so(t => $doc("modTier" -> t, "tier" -> t))
      ++ note.filter(_ != "").so(n => $doc("modNote" -> n))
    val unsets = note.exists(_ == "").so($unset("modNote")) // "" is unset, none to ignore
    mod.foreach(m => irc.ublogBlog(blogger, m.username, tier.map(Tier.name), note))
    val id = UblogBlog.Id.User(blogger)
    for
      _ <- colls.blog.update.one($id(id), $set(setFields) ++ unsets, upsert = true)
      _ <- tier.so(onTierChange(id, _))
    yield ()

  def modPost(
      post: UblogPost,
      d: UblogForm.ModPostData
  )(using mod: Me): Fu[Option[UblogAutomod.Assessment]] =
    def maybeCopy(v: Option[String], base: Option[String]) =
      v match
        case Some("") => none // form sends empty string to unset
        case None => base
        case _ => v
    if !d.hasUpdates then fuccess(post.automod)
    else
      val base = post.automod.getOrElse(Assessment(quality = Quality.good))
      val assessment = Assessment(
        quality = d.quality | base.quality,
        evergreen = d.evergreen.orElse(base.evergreen),
        flagged = maybeCopy(d.flagged, base.flagged),
        commercial = maybeCopy(d.commercial, base.commercial),
        lockedBy = mod.some
      )
      for _ <- colls.post.updateField($id(post.id), "automod", assessment)
      yield assessment.some

  def setFeatured(post: UblogPost, data: UblogForm.ModPostData)(using
      me: Me
  ): Fu[Option[UblogPost.Featured]] =
    if data.featured.isEmpty && data.featuredUntil.isEmpty then fuccess(post.featured)
    else
      val featured = data.featured.orZero.option:
        UblogPost.Featured(
          me.userId,
          at = data.featuredUntil.isEmpty.option(nowInstant),
          until = data.featuredUntil.map(nowInstant.plusDays)
        )
      for _ <- colls.post.updateOrUnsetField($id(post.id), "featured", featured)
      yield featured

  private def onTierChange(blog: UblogBlog.Id, tier: Tier): Funit =
    (tier <= Tier.LOW).so(unfeatureAllOf(blog))

  private def unfeatureAllOf(blog: UblogBlog.Id): Funit =
    colls.post.unsetField($doc("blog" -> blog), "featured").void

  private[ublog] def setShadowban(userId: UserId, v: Boolean) = {
    if v then fuccess(Tier.HIDDEN)
    else userApi.byId(userId).map(_.fold(Tier.HIDDEN)(Tier.default))
  }.flatMap: t =>
    modBlog(userId, t.some, none)

  def canBlog(u: User) = lila.core.perm.Granter.of(_.PublishOfficialBlog)(u) || u.isVerified || {
    !u.isBot && {
      (u.count.game > 0 && u.createdSinceDays(2)) || u.hasTitle || u.isPatron
    }
  }

  private[ublog] def countVisiblePosts(select: Bdoc): Fu[Int] =
    colls.post
      .aggregateOne(): framework =>
        import framework.*
        Match(select ++ $doc("live" -> true)) -> (
          visiblePreviewStages(colls.post, framework) :+
            PipelineOperator($doc("$count" -> "nb"))
        )
      .map(_.flatMap(_.getAsOpt[Int]("nb")).getOrElse(0))

  private[ublog] def aggregateVisiblePosts(
      select: Bdoc,
      offset: Int,
      length: Int,
      sort: BlogsBy = BlogsBy.newest,
      textSearch: Boolean = false
  ) =
    colls.post
      .aggregateList(length, _.sec): framework =>
        import framework.*
        val aggSort = sort match
          case BlogsBy.oldest => Ascending("lived.at")
          case BlogsBy.likes => Descending("likes")
          case _ => Descending("lived.at")
        Match(select ++ $doc("live" -> true)) -> {
          (if textSearch && sort == BlogsBy.score then
             List(
               PipelineOperator($doc("$set" -> $doc("score" -> $doc("$meta" -> "textScore")))),
               PipelineOperator($doc("$sort" -> $doc("score" -> -1, "_id" -> 1)))
             )
           else List(Sort(aggSort))) :::
            visiblePreviewStages(colls.post, framework) :::
            List(Skip(offset), Limit(length))
        }
      .map: docs =>
        for
          doc <- docs
          post <- doc.asOpt[UblogPost.PreviewPost]
        yield post

  private def visiblePreviewStages(
      coll: Coll,
      framework: coll.AggregationFramework.type,
      minimumTier: Tier = Tier.LOW
  ) =
    import framework.*
    List(
      PipelineOperator:
        $lookup.simple(
          from = colls.blog,
          as = "blog",
          local = "blog",
          foreign = "_id",
          pipe = List(
            $doc("$match" -> $expr($doc("$gte" -> $arr("$tier", minimumTier)))),
            $doc("$project" -> $id(true))
          )
        )
      ,
      UnwindField("blog"),
      PipelineOperator:
        $lookup.simple(
          from = userRepo.coll,
          as = "user",
          local = "created.by",
          foreign = "_id",
          pipe = List(
            $doc("$match" -> $doc(lila.core.user.BSONFields.enabled -> true)),
            $doc("$project" -> $id(true))
          )
        )
      ,
      UnwindField("user"),
      Project(previewPostProjection ++ $doc("blog" -> "$blog._id"))
    )

  object image:
    private def ref(post: UblogPost) = s"ublogHead:${post.id}"

    def upload(user: User, post: UblogPost, picture: PicfitApi.FilePart): Fu[UblogPost] = for
      pic <- picfitApi.uploadFile(picture, userId = user.id, ref(post).some)
      image = post.image.fold(UblogImage(pic.id))(_.copy(id = pic.id))
      _ <- colls.post.updateField($id(post.id), "image", image)
    yield post.copy(image = image.some)

    def deleteAll(post: UblogPost): Funit = for
      _ <- deleteImage(post)
      _ <- picfitApi.pullRef("ublog:${post.id}") // not ublogHead
    yield ()

    def delete(post: UblogPost): Fu[UblogPost] = for
      _ <- deleteImage(post)
      _ <- colls.post.unsetField($id(post.id), "image")
    yield post.copy(image = none)

    def deleteImage(post: UblogPost): Funit = picfitApi.pullRef(ref(post))
