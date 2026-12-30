package controllers

import play.api.libs.json.*
import play.api.mvc.*
import scalalib.Json.given
import scalalib.paginator.Paginator

import lila.app.{ *, given }
import lila.common.HTTPRequest
import lila.core.id.RelayRoundId
import lila.core.misc.lpv.LpvEmbed
import lila.core.socket.Sri
import lila.core.study.StudyOrder
import lila.core.data.ErrorMsg
import lila.study.JsonView.JsData
import lila.study.PgnDump.WithFlags
import lila.study.Study.WithChapter
import lila.study.{ Who, Chapter, Orders, Settings, Study as StudyModel, StudyForm }
import lila.ui.Page
import lila.mon.extensions.*
import lila.xiangqi.{ Xiangqi, UciPath }

final class Study(
    env: Env,
    editorC: => Editor,
    userAnalysisC: => UserAnalysis,
    apiC: => Api
) extends LilaController(env):

  private def pgnDump = env.study.pgnDump

  private val newStudyFlash = "newStudy"

  private def requestedVariant(using Context): Option[lila.xiangqi.GameVariant] =
    get("variant").flatMap(k =>
      lila.xiangqi.GameVariant.fromKey(k).toOption.filter(lila.xiangqi.VariantPolicy.study)
    )

  private lazy val localAnalysisLimit = lila.memo.RateLimit[UserId](
    credits = 6,
    duration = 1.minute,
    key = "study.localAnalysis"
  )(using env.net.rateLimit)

  def search(text: String, page: Int, order: Option[StudyOrder]) =
    OpenOrScopedBody(parse.anyContent)(_.Study.Read, _.Web.Mobile):
      Reasonable(page):
        WithProxy: proxy ?=>
          val variant = requestedVariant
          val maxLen =
            if proxy.isFloodish then 50
            else if ctx.req.client.isCrawler then 80
            else if ctx.isAnon then 100
            else 200
          text.trim.nonEmptyOption.filter(_.sizeIs > 2).filter(_.sizeIs < maxLen) match
            case None => allResults(Orders.default, page)
            case Some(clean) =>
              limit.enumeration.search(rateLimited):
                env
                  .studySearch(clean.take(100), order | StudyOrder.relevant, page, variant)
                  .flatMap: pag =>
                    negotiate(
                      Ok.page(views.study.list.search(pag, order | StudyOrder.relevant, text, variant)),
                      apiStudies(pag)
                    )

  def homeLang(lang: scalalib.model.Language, page: Int) =
    LangPage(routes.Study.allDefault())(allResults(StudyOrder.hot, page))(lang)

  def allDefault(page: Int) = all(StudyOrder.hot, page)

  def all(order: StudyOrder, page: Int) = OpenOrScoped(_.Study.Read, _.Web.Mobile):
    allResults(order, page)

  private val listPageLimit = Max(40)

  private def allResults(order: StudyOrder, page: Int)(using Context) =
    val variant = requestedVariant
    if !Orders.withoutSelector.contains(order) then Reasonable(page)(Redirect(routes.Study.allDefault(page)))
    else
      negotiate(
        Reasonable(page, listPageLimit, notFound):
          env.study.pager
            .all(order, page, variant, Some(listPageLimit.value))
            .flatMap: pag =>
              if missingPage(page, pag) then notFound
              else preloadMembers(pag).flatMap(_ => Ok.page(views.study.list.all(pag, order, variant)))
        ,
        Reasonable(page, listPageLimit):
          for
            pag <- env.study.pager.all(order, page, variant)
            _ <- preloadMembers(pag)
          yield apiStudies(pag)
      )

  def byOwnerDefault(username: UserStr, page: Int) = byOwner(username, Orders.default, page)

  def byOwner(username: UserStr, order: StudyOrder, page: Int) = Open:
    Found(meOrFetch(username)): owner =>
      val variant = requestedVariant
      for
        pag <- env.study.pager.byOwner(owner, order, page, variant)
        _ <- preloadMembers(pag)
        res <- negotiate(Ok.page(views.study.list.byOwner(pag, order, owner, variant)), apiStudies(pag))
      yield res

  def mine = MyStudyPager(
    env.study.pager.mine,
    (pag, order, variant) =>
      env.study.topicApi.userTopics(summon[Me]).map(views.study.list.mine(pag, order, _, variant))
  )

  def minePublic = MyStudyPager(env.study.pager.minePublic, views.study.list.minePublic)

  def minePrivate = MyStudyPager(env.study.pager.minePrivate, views.study.list.minePrivate)

  def mineMember = MyStudyPager(
    env.study.pager.mineMember,
    (pag, order, variant) =>
      env.study.topicApi.userTopics(summon[Me]).map(views.study.list.mineMember(pag, order, _, variant))
  )

  def mineLikes = MyStudyPager(env.study.pager.mineLikes, views.study.list.mineLikes)

  private type StudyPager = Paginator[StudyModel.WithChaptersAndLiked]

  private def MyStudyPager(
      makePager: (StudyOrder, Int, Option[lila.xiangqi.GameVariant]) => Me ?=> Fu[StudyPager],
      render: (StudyPager, StudyOrder, Option[lila.xiangqi.GameVariant]) => Context ?=> Me ?=> Fu[Page]
  ) = (order: StudyOrder, page: Int) =>
    AuthOrScoped(_.Web.Mobile) { ctx ?=> me ?=>
      val variant = requestedVariant
      for
        pager <- makePager(order, page, variant)
        _ <- preloadMembers(pager)
        res <- negotiate(Ok.async(render(pager, order, variant)), apiStudies(pager))
      yield res
    }

  def byTopic(name: String, order: StudyOrder, page: Int) = Open:
    Found(lila.study.StudyTopic.fromStr(name)): topic =>
      val variant = requestedVariant
      for
        pag <- env.study.pager.byTopic(topic, order, page, variant)
        _ <- preloadMembers(pag)
        res <- negotiate(
          Ok.async:
            ctx.userId
              .traverse(env.study.topicApi.userTopics)
              .map(views.study.list.topic.show(topic, pag, order, _, variant))
          ,
          apiStudies(pag)
        )
      yield res

  private def preloadMembers(pag: Paginator[StudyModel.WithChaptersAndLiked]) =
    env.user.lightUserApi.preloadMany(
      pag.currentPageResults.view
        .flatMap(_.study.members.members.values.take(StudyModel.previewNbMembers))
        .map(_.id)
        .toSeq
    )

  private def apiStudies(pager: Paginator[StudyModel.WithChaptersAndLiked]) =
    given Writes[StudyModel.WithChaptersAndLiked] = Writes(env.study.jsonView.pagerData)
    Ok(Json.obj("paginator" -> pager))

  private def orRelayRedirect(id: StudyId, chapterId: Option[StudyChapterId] = None)(
      f: => Fu[Result]
  )(using ctx: Context): Fu[Result] =
    if HTTPRequest.isRedirectable(ctx.req)
    then
      env.relay.api
        .byIdWithTour(id.into(RelayRoundId))
        .flatMap:
          _.fold(f): rt =>
            Redirect(chapterId.fold(rt.call)(rt.call))
    else f

  private def showQuery(query: Option[WithChapter])(using ctx: Context): Fu[Result] =
    Found(query): oldSc =>
      CanView(oldSc.study) {
        if !oldSc.study.notable && ctx.req.client.isCrawler
        then notFound
        else
          negotiate(
            html =
              val human = ctx.req.client.isHuman
              for
                (sc, data) <- getJsonData(oldSc, withChapters = true)
                chat <- human.so(chatOf(sc.study))
                sVersion <- human.so(env.study.version(sc.study.id))
                streamers <- human.so(streamerCache.get(sc.study.id))
                initialSetup = ctx.userId.contains(sc.study.ownerId) &&
                  ctx.req.flash.get(newStudyFlash).contains(sc.study.id.value)
                pageData =
                  if initialSetup then
                    val setup = if sc.hasInitialPlaceholder then "blank" else "populated"
                    data.copy(study = data.study + ("initialSetup" -> JsString(setup)))
                  else data
                page <- renderPage(
                  views.study.show(sc.study, sc.chapter, pageData, chat, sVersion, streamers)
                )
              yield Ok
                .rendered(page)
                .withCanonical(routes.Study.chapter(sc.study.id, sc.chapter.id))
                .enforceCrossSiteIsolation
            ,
            json = for
              (sc, data) <- getJsonData(
                oldSc,
                withChapters = getBool("chapters") || ctx.req.client.isLichobile
              )
              chatOpt <- ctx.req.client.isXhr.not.so(chatOf(sc.study))
              sVersion <- ctx.req.client.isMobile.option(env.study.version(sc.study.id)).sequence
              jsChat = chatOpt.map: c =>
                env.chat.json.mobile(c, writeable = ctx.userId.so(sc.study.canChat))
            yield Ok:
              Json.obj(
                "study" -> data.study.add("chat" -> jsChat).add("socketVersion" -> sVersion),
                "analysis" -> data.analysis
              )
          )
      }(privateUnauthorizedFu(oldSc.study), privateForbiddenFu(oldSc.study))
    .dmap(_.noCache)

  private[controllers] def getJsonData(sc: WithChapter, withChapters: Boolean)(using
      ctx: Context
  ): Fu[(WithChapter, JsData)] =
    for
      (studyFromDb, chapterPre) <- env.study.api.maybeResetAndGetChapter(sc.study, sc.chapter)
      chapter = get("pov")
        .flatMap(Xiangqi.Side.fromKey(_).toOption)
        .foldLeft(chapterPre)(_.withOrientation(_))
      study <- env.relay.api.reconfigureStudy(studyFromDb, chapter)
      previews <- withChapters.optionFu(env.study.preview.jsonList(study.id))
      _ <- env.user.lightUserApi.preloadMany(study.members.ids.toList)
      pov = userAnalysisC.makePov(chapter.root.gameAt(UciPath.root).fold(sys.error, identity))
      resolvedAnalysis <- env.study.chapterAnalysis(chapter)
      analysis = resolvedAnalysis.analysis
      division = analysis.isDefined.option(env.study.serverEvalMerger.divisionOf(chapter))
      baseData <- env.analyse.externalEngine.withExternalEngines(
        env.round.jsonView.userAnalysisJson(
          pov,
          ctx.pref,
          chapter.root.fen.some,
          chapter.setup.orientation,
          owner = false,
          notationStyle = ctx.pref.xiangqiNotationStyle(ctx.lang),
          division = division
        )
      )
      withMembers = !study.isRelay || isGrantedOpt(_.StudyAdmin) || ctx.me.exists(study.isMember)
      studyJson <- env.study.jsonView.full(
        study,
        chapter,
        previews,
        withMembers = withMembers,
        analysis = resolvedAnalysis
      )
      lichobile = HTTPRequest.isLichobile(ctx.req)
      nativeTree = lila.study.JsonView.analysisTree(chapter, resolvedAnalysis)
      variant = pov.game.nativeVariant
      nativeGame = (baseData \ "game").as[JsObject] +
        ("variant" -> Json.obj("key" -> variant.key, "name" -> variant.name, "short" -> variant.name))
    yield WithChapter(study, chapter) -> JsData(
      study = studyJson,
      analysis = (baseData + ("game" -> nativeGame))
        .add("tree" -> nativeTree.some)
        .add("analysis" -> analysis.map { env.analyse.jsonView.bothPlayers(chapter.root.ply, _) })
    )

  def show(id: StudyId) = OpenOrScoped(_.Study.Read, _.Web.Mobile):
    orRelayRedirect(id):
      env.study.api.byIdWithChapter(id).flatMap(showQuery)

  def chapter(id: StudyId, chapterId: StudyChapterId) = OpenOrScoped(_.Study.Read, _.Web.Mobile):
    orRelayRedirect(id, chapterId.some):
      env.study.api
        .byIdWithChapter(id, chapterId)
        .flatMap:
          case None =>
            env.study.studyRepo
              .exists(id)
              .flatMap:
                if _ then negotiate(Redirect(routes.Study.show(id)), notFoundJson())
                else showQuery(none)
          case sc => showQuery(sc)

  def chapterConfig(id: StudyId, chapterId: StudyChapterId) = Open:
    Found(env.study.api.byId(id)): study =>
      CanView(study) {
        Found(env.study.chapterRepo.byIdAndStudy(chapterId, id)): chapter =>
          Ok(env.study.jsonView.chapterConfig(chapter))
      }(privateForbiddenFu(study), privateForbiddenFu(study))

  def localAnalysis(id: StudyId, chapterId: StudyChapterId) = AuthBody(parse.json(512 * 1024)) {
    ctx ?=> me ?=>
      localAnalysisLimit(me.userId, rateLimited) {
        ctx.body.body
          .validate[lila.study.LocalAnalysis.Data]
          .fold(
            _ => fuccess(BadRequest("Invalid chapter analysis")),
            data =>
              env.study.api
                .saveLocalAnalysis(id, chapterId, data)(Who(me.userId, Sri("local-analysis")))
                .map(saved => if saved then Ok(Json.obj("saved" -> true)) else Forbidden)
                .recover { case error: IllegalArgumentException => Conflict(error.getMessage) }
          )
      }
  }

  private[controllers] def chatOf(study: lila.study.Study)(using ctx: Context) = {
    ctx.kid.no && ctx.noBot // no public chats for kids and bots
  }.optionFu:
    env.chat.api.userChat
      .findMine(study.id.into(ChatId))
      .mon(lila.mon.chat.fetch("study"))

  def createAs = AuthBody { ctx ?=> me ?=>
    bindForm(StudyForm.importGame.form)(
      jsonFormError,
      data =>
        for
          owner <- env.study.api.recentByOwnerWithChapterCount(me, 50)
          contrib <- env.study.api.recentByContributorWithChapterCount(me, 50)
          res <-
            if owner.isEmpty && contrib.isEmpty then createStudy(data)
            else
              val back = HTTPRequest
                .referer(ctx.req)
                .orElse:
                  data.fen.map(editorC.editorUrl)
              Ok.page(views.study.create(data, owner, contrib, back))
        yield res
    )
  }

  def create = AuthBody { ctx ?=> me ?=>
    bindForm(StudyForm.importGame.form)(
      jsonFormError,
      createStudy
    )
  }

  private def createStudy(data: StudyForm.importGame.Data)(using ctx: Context, me: Me) =
    val cost = if !data.isNewStudy then 0 else if coachOrTitled then 1 else 2
    limit.studyCreate(me.userId -> ctx.ip, rateLimited, cost):
      Found(env.study.api.importGame(lila.study.StudyMaker.ImportGame(data), me, ctx.pref.showRatings)) {
        sc =>
          val result = Redirect(routes.Study.chapter(sc.study.id, sc.chapter.id))
          if data.isNewStudy then result.flashing(newStudyFlash -> sc.study.id.value) else result
      }.recover:
        case lila.study.StudyValidationException(error) => JsonBadRequest(error)

  def apiCreate = ScopedBody(_.Study.Write, _.Web.Mobile) { _ ?=> me ?=>
    bindForm(StudyForm.form)(
      jsonFormError,
      data =>
        limit.studyCreate(me.userId -> ctx.ip, rateLimited, if coachOrTitled then 1 else 2):
          for sc <- env.study.api.create(data)
          yield JsonOk(Json.obj("id" -> sc.study.id))
    )
  }

  private def coachOrTitled(using me: Me) = isGranted(_.Coach) || me.hasTitle

  def delete(id: StudyId) = Auth { _ ?=> me ?=>
    Found(env.study.api.byIdAndOwnerOrAdmin(id, me)): study =>
      for
        round <- env.relay.api.deleteRound(id.into(RelayRoundId))
        _ <- env.study.api.delete(study)
      yield round match
        case None => Redirect(routes.Study.mine(StudyOrder.hot))
        case Some(tour) => Redirect(routes.RelayTour.show(tour.slug, tour.id))
  }

  def apiChapterDelete(id: StudyId, chapterId: StudyChapterId) = ScopedBody(_.Study.Write, _.Web.Mobile) {
    _ ?=> me ?=>
      Found(env.study.api.byIdAndOwnerOrAdmin(id, me)): study =>
        env.study.api.deleteChapter(study.id, chapterId)(Who(me.userId, Sri("api"))).inject(NoContent)
  }

  def clearChat(id: StudyId) = Auth { _ ?=> me ?=>
    env.study.api
      .isOwnerOrAdmin(id, me)
      .flatMapz:
        env.chat.api.userChat.clear(id.into(ChatId))
      .inject(Redirect(routes.Study.show(id)))
  }

  private def doImportPgn(id: StudyId, data: StudyForm.importPgn.Data, sri: Sri)(
      f: (List[Chapter], Option[ErrorMsg]) => Result
  )(using ctx: Context, me: Me): Future[Result] =
    scala.util
      .Try(data.toChapterDatas)
      .fold(
        error => fuccess(f(Nil, Some(ErrorMsg(error.getMessage)))),
        chapterDatas =>
          limit.studyPgnImport(me, rateLimited, cost = chapterDatas.size):
            env.study.api
              .importPgns(id, chapterDatas, sticky = data.sticky, ctx.pref.showRatings)(Who(me, sri))
              .map(f.tupled)
      )

  def importPgn(id: StudyId) = AuthBody { ctx ?=> me ?=>
    ctx.req.queryString
      .get("sri")
      .flatMap(Sri.parseQuery)
      .so: sri =>
        bindForm(StudyForm.importPgn.form)(
          doubleJsonFormError,
          data =>
            doImportPgn(id, data, sri): (_, errors) =>
              errors.fold(NoContent)(BadRequest(_))
        )
  }

  def apiImportPgn(id: StudyId) = ScopedBody(_.Study.Write, _.Web.Mobile) { ctx ?=> me ?=>
    bindForm(StudyForm.importPgn.form)(
      jsonFormError,
      data =>
        doImportPgn(id, data, Sri("api")): (chapters, errors) =>
          import lila.study.ChapterPreview.json.given
          import lila.playerDirectory.Federation.find
          val previews = chapters.map(env.study.preview.fromChapter(_))
          JsonOk(Json.obj("chapters" -> previews, "error" -> errors))
    )
  }

  def admin(id: StudyId) = Auth { ctx ?=> me ?=>
    Found(env.study.api.byId(id)): study =>
      getBoolOpt("unfeature") match
        case Some(true) if lila.study.canUnfeature =>
          for
            _ <- env.study.studyRepo.unfeature(id, true)
            _ <- env.mod.logApi.studyUnfeature(study)
          yield Redirect(HTTPRequest.referer(ctx.req) | routes.Study.allDefault().url)
        case None if isGranted(_.StudyAdmin) =>
          for
            _ <- env.study.api.becomeAdmin(id, me)
            _ <- env.relay.api.becomeStudyAdmin(id, me)
          yield if HTTPRequest.isXhr(ctx.req) then NoContent else Redirect(routes.Study.show(id))
        case _ => authorizationFailed
  }

  def embed(studyId: StudyId, chapterId: StudyChapterId) = Anon:
    InEmbedContext:
      def notFound = NotFound.rendered(views.study.embed.notFound)
      env.study.api
        .byId(studyId)
        .flatMap:
          _.fold(notFound.toFuccess): study =>
            val finalChapterId = if chapterId.value == "autochap" then study.position.chapterId else chapterId
            env.api.textLpvExpand
              .getChapterPgn(studyId, finalChapterId)
              .map:
                case Some(LpvEmbed.PublicPgn(pgn)) =>
                  Ok.rendered(views.study.embed(study, finalChapterId, pgn))
                case _ => notFound

  def cloneStudy(id: StudyId) = Auth { ctx ?=> _ ?=>
    Found(env.study.api.byId(id)): study =>
      CanView(study, study.settings.cloneable.some) {
        Ok.page(views.study.clone(study))
      }(privateUnauthorizedFu(study), privateForbiddenFu(study))
  }

  def cloneApply(id: StudyId) = Auth { ctx ?=> me ?=>
    limit.studyClone(me.userId -> ctx.ip, rateLimited, if coachOrTitled then 1 else 3):
      Found(env.study.api.byId(id)) { prev =>
        CanView(prev, prev.settings.cloneable.some) {
          env.study.api
            .cloneWithChat(me, prev)
            .map:
              case Some(study) =>
                Redirect(routes.Study.show(study.id)).flashing(newStudyFlash -> study.id.value)
              case None => Redirect(routes.Study.show(prev.id))
        }(privateUnauthorizedFu(prev), privateForbiddenFu(prev))
      }
  }

  def pgn(id: StudyId) = Open:
    pgnWithFlags(id, identity)

  def apiPgn(id: StudyId) = AnonOrScoped(_.Study.Read, _.Web.Mobile): ctx ?=>
    pgnWithFlags(id, identity)

  def pgnWithFlags(id: StudyId, flags: Update[WithFlags])(using Context) =
    Found(env.study.api.byId(id)): study =>
      HeadLastModifiedAt(study.updatedAt):
        val limiter = if study.isRelay then limit.relayPgn else limit.studyPgn
        limiter[Fu[Result]](req.ipAddress, rateLimited, msg = id.value):
          CanView(study, study.settings.shareable.some)(doPgn(study, flags))(
            privateUnauthorizedFu(study),
            privateForbiddenFu(study)
          )

  private def doPgn(study: StudyModel, flags: Update[WithFlags])(using Context) =
    def makeStudySource = pgnDump.chaptersOf(study, _ => flags(pgnDump.requestPgnFlags()))
    def pgnSource = org.apache.pekko.stream.scaladsl.Source.futureSource:
      if study.isRelay
      then env.relay.pgnStream.ofStudy(study).map(_ | makeStudySource)
      else fuccess(makeStudySource)
    apiC.download(pgnSource): source =>
      Ok.chunked(source.throttle(20, 1.second))
        .asAttachmentStream(s"${pgnDump.filename(study)}.pgn")
        .as(pgnContentType)
        .withDateHeaders(lastModified(study.updatedAt))

  def chapterPgn(id: StudyId, chapterId: StudyChapterId) = Open:
    doChapterPgn(id, chapterId, notFound, privateUnauthorizedFu, privateForbiddenFu)

  def apiChapterPgn(id: StudyId, chapterId: StudyChapterId) =
    AnonOrScoped(_.Study.Read, _.Web.Mobile): ctx ?=>
      doChapterPgn(
        id,
        chapterId,
        fuccess(NotFound("Study or chapter not found")),
        _ => fuccess(Unauthorized("This study is now private")),
        _ => fuccess(Forbidden("This study is now private"))
      )

  private def doChapterPgn(
      id: StudyId,
      chapterId: StudyChapterId,
      studyNotFound: => Fu[Result],
      studyUnauthorized: StudyModel => Fu[Result],
      studyForbidden: StudyModel => Fu[Result]
  )(using Context) =
    env.study.api
      .byIdWithChapter(id, chapterId)
      .flatMap:
        _.fold(studyNotFound) { case sc @ WithChapter(study, chapter) =>
          CanView(study) {
            def makeChapterPgn = pgnDump.ofChapter(study, pgnDump.requestPgnFlags())(chapter)
            for
              pgn <-
                if study.isRelay
                then env.relay.pgnStream.requestedChapter(sc).getOrElse(makeChapterPgn)
                else makeChapterPgn
              analysisJson <- getBool("analysisHeader").so:
                env.study
                  .chapterAnalysis(chapter)
                  .map: resolved =>
                    resolved.analysis.map: analysis =>
                      val division = env.study.serverEvalMerger.divisionOf(chapter)
                      env.analyse.jsonView.analysisHeader(chapter.root, division, analysis)
              filename = s"${pgnDump.filename(study, chapter)}.pgn"
              res = Ok(pgn.toString).as(pgnContentType).asAttachment(filename)
              resWithAnalysis = analysisJson.fold(res): a =>
                res.withHeaders("X-LiXiangQi-Analysis" -> Json.stringify(a))
            yield resWithAnalysis
          }(studyUnauthorized(study), studyForbidden(study))
        }

  def apiExportPgn(username: UserStr) = OpenOrScoped(_.Study.Read, _.Web.Mobile): ctx ?=>
    val name =
      if username.value == "me"
      then ctx.me.fold(UserName("me"))(_.username)
      else username.into(UserName)
    val userId = name.id
    val isMe = ctx.me.exists(_.is(userId))
    val makeStream = env.study.studyRepo
      .sourceByOwner(userId, isMe)
      .flatMapConcat(pgnDump.chaptersOf(_, _ => pgnDump.requestPgnFlags()))
      .throttle(if isMe then 20 else 10, 1.second)
    apiC.download(makeStream, userId.some): source =>
      Ok.chunked(source)
        .asAttachmentStream(s"${name}-${if isMe then "all" else "public"}-studies.pgn")
        .as(pgnContentType)

  def apiListByOwner(username: UserStr) = OpenOrScoped(_.Study.Read, _.Web.Mobile): ctx ?=>
    val isMe = ctx.is(username)
    apiC.jsonDownload:
      env.study.studyRepo
        .sourceByOwner(username.id, isMe)
        .throttle(if isMe then 50 else 20, 1.second)
        .map(lila.study.JsonView.metadata)

  def chapterGif(
      id: StudyId,
      chapterId: StudyChapterId,
      theme: Option[String],
      piece: Option[String],
      showGlyphs: Boolean
  ) = Open:
    Found(env.study.api.byIdWithChapter(id, chapterId)):
      case WithChapter(study, chapter) =>
        CanView(study) {
          env.study.gifExport
            .ofChapter(
              chapter,
              theme,
              piece,
              showGlyphs,
              lila.common.HTTPRequest.queryStringBoolOpt("coordinates")
            )
            .map: stream =>
              Ok.chunked(stream)
                .asAttachmentStream(s"${pgnDump.filename(study, chapter)}.gif")
                .as("image/gif")
            .recover { case lila.core.lilaism.LilaInvalid(msg) =>
              BadRequest(msg)
            }
        }(privateUnauthorizedFu(study), privateForbiddenFu(study))

  def apiChapterTagsUpdate(studyId: StudyId, chapterId: StudyChapterId) =
    AuthOrScopedBody(_.Study.Write, _.Web.Mobile) { _ ?=> _ ?=>
      bindForm(StudyForm.chapterTagsForm)(
        jsonFormError,
        pgn => env.study.api.updateChapterTagsFromApi(studyId, chapterId, pgn).inject(NoContent)
      )
    }

  def apiChapterPgnMovesUpdate(studyId: StudyId, chapterId: StudyChapterId) =
    AuthOrScopedBody(_.Study.Write, _.Web.Mobile) { _ ?=> me ?=>
      bindForm(StudyForm.replaceChapterPgnMoves)(
        jsonFormError,
        pgnStr =>
          env.study.api
            .replaceChapterPgnMoves(studyId, chapterId, pgnStr)
            .map:
              if _ then NoContent
              else JsonBadRequest(s"Invalid or forbidden chapter $studyId/$chapterId")
            .recover:
              case lila.study.StudyValidationException(error) => JsonBadRequest(error)
      )
    }

  def topicAutocomplete = Anon:
    get("term").filter(_.nonEmpty) match
      case None => BadRequest("No search term provided")
      case Some(term) =>
        import lila.common.Json.given
        env.study.topicApi.findLike(term, getUserStr("user").map(_.id)).map { JsonOk(_) }

  def topics = OpenOrScoped():
    for
      popular <- env.study.topicApi.popular(50)
      ofUser = ctx.userId.ifTrue(ctx.isWebAuth || ctx.oauth.exists(_.has(_.Study.Read)))
      mine <- ofUser.traverse(env.study.topicApi.userTopics)
      result <- negotiate(
        Ok.page(views.study.list.topic.index(popular, mine, mine.map(StudyForm.topicsForm))),
        Ok(Json.obj("popular" -> popular).add("mine" -> mine))
      )
    yield result

  def setTopics = AuthBody { ctx ?=> me ?=>
    bindForm(StudyForm.topicsForm)(
      _ => Redirect(routes.Study.topics),
      topics => env.study.topicApi.userTopics(me, topics).inject(Redirect(routes.Study.topics))
    )
  }

  def staffPicks = Open:
    pageHit
    FoundPage(env.cms.renderKey("studies-staff-picks")): page =>
      val featured = isGrantedOpt(_.StudyAdmin).option(env.study.pager.featured.setting.form)
      views.study.staffPicks(page, featured)

  def whatAreStudies = Open:
    pageHit
    FoundPage(env.cms.renderKey("what-are-studies")): page =>
      views.study.whatAreStudies(page)

  def staffPicksPost = SecureBody(_.StudyAdmin) { _ ?=> _ ?=>
    bindForm(env.study.pager.featured.setting.form)(
      _ => Redirect(routes.Study.staffPicks),
      v => env.study.pager.featured.setting.setString(v.toString).inject(Redirect(routes.Study.staffPicks))
    )
  }

  def privateUnauthorizedJson = Unauthorized(jsonError("This study is now private"))
  def privateUnauthorizedFu(study: StudyModel)(using Context) = negotiate(
    Unauthorized.page(views.study.privateStudy(study)),
    privateUnauthorizedJson
  )

  def privateForbiddenJson = forbiddenJson("This study is now private")
  def privateForbiddenFu(study: StudyModel)(using Context) = negotiate(
    Forbidden.page(views.study.privateStudy(study)),
    privateForbiddenJson
  )

  def CanView(study: StudyModel, userSelection: Option[Settings.UserSelection] = none)(
      f: => Fu[Result]
  )(unauthorized: => Fu[Result], forbidden: => Fu[Result])(using me: Option[Me]): Fu[Result] =
    def withUserSelection =
      if userSelection.forall(Settings.UserSelection.allows(_, study, me.map(_.userId))) then f
      else forbidden
    me match
      case _ if !study.isPrivate => withUserSelection
      case None => unauthorized
      case Some(me) if study.members.contains(me.value) => withUserSelection
      case _ => forbidden

  private val streamerCache =
    env.memo.cacheApi[StudyId, List[UserId]](64, "study.streamers"):
      _.expireAfterWrite(10.seconds).buildAsyncFuture: studyId =>
        env.study.findConnectedUsersIn(studyId)(env.streamer.liveApi.streamerUserIds)

  def glyphs(lang: String) = Anon:
    Found(play.api.i18n.Lang.get(lang)): lang =>
      JsonOk:
        lila.study.JsonView.glyphs(using env.translator.to(lang))
      .headerCacheSeconds(3600)
