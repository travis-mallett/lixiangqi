package controllers

import org.apache.pekko.stream.scaladsl.*
import play.api.http.ContentTypes
import play.api.libs.EventSource
import play.api.libs.json.*
import play.api.mvc.*
import scalalib.paginator.Paginator

import lila.app.{ *, given }
import lila.common.HTTPRequest
import lila.common.Json.given
import lila.core.user.LightRank
import lila.core.userId.UserSearch
import lila.core.security.IsProxy
import lila.game.GameFilter
import lila.mod.UserWithModlog
import lila.rating.UserPerfsExt.*
import lila.security.UserLogins
import lila.ui.ScalatagsTemplate.{ attr, div, stringAttr }
import lila.user.{ WithPerfsAndEmails, XiangqiPersonalRank }
import lila.mon.extensions.*

final class User(
    override val env: Env,
    roundC: => Round,
    gameC: => Game,
    modC: => Mod
) extends LilaController(env):

  import env.relation.api as relationApi
  import env.gameSearch.userGameSearch
  import env.user.lightUserApi

  def tv(username: UserStr) = Open:
    Found(meOrFetch(username)): user =>
      tvGame(user.id).flatMap:
        case None => fuccess(Redirect(routes.User.show(username)))
        case Some(Right(game)) => fuccess(Redirect(routes.ThreeKingdoms.game(game.id)))
        case Some(Left(pov)) =>
          ctx.me.filterNot(_ => pov.game.bothPlayersHaveMoved).flatMap { Pov(pov.game, _) } match
            case Some(mine) => Redirect(routes.Round.player(mine.fullId))
            case _ => roundC.watch(pov, userTv = user.some)

  def tvExport(username: UserStr) = Anon:
    tvGame(username.id).flatMap:
      case None => NotFound("No ongoing game")
      case Some(game) => gameC.exportGame(game.fold(_.gameId, _.id))

  private def tvGame(user: UserId): Fu[Option[Either[Pov, lila.threeKingdoms.KingdomGame]]] =
    val duel = env.round.currentlyPlaying.exec(user).orElse(env.round.lastPlayed(user))
    val kingdoms = env.threeKingdoms.repo
      .activeFor(user)
      .map(_.headOption)
      .orElse(env.threeKingdoms.repo.history(Some(user), None, 1).map(_.headOption))
    duel
      .zip(kingdoms)
      .map:
        case (Some(pov), Some(game)) =>
          val chooseKingdoms = if pov.game.playable != !game.position.finished then !game.position.finished
          else game.movedAt.isAfter(pov.game.movedAt)
          Some(if chooseKingdoms then Right(game) else Left(pov))
        case (pov, game) => game.map(Right(_)).orElse(pov.map(Left(_)))

  private def gamesForLichobile(u: UserModel, filter: String, page: Int)(using BodyContext[?]) =
    userGames(u, filter, page).map: pag =>
      import scalalib.Json.given
      given Writes[lila.app.mashup.GameHistoryEntry] = Writes:
        case lila.app.mashup.GameHistoryEntry.Duel(g) => env.game.userGameApi.write(g, ctx.me)(using ctx.lang)
        case lila.app.mashup.GameHistoryEntry.Kingdoms(g) => env.threeKingdoms.json(g)
      Ok(Json.obj("paginator" -> pag, "filter" -> filter))

  private val userShowHtmlRateLimit =
    env.security.ipTrust.rateLimit(3_000, 1.day, "user.show.html.ip", _.antiScraping(dch = 10, others = 4))

  def show(username: UserStr) = OpenOrScopedBody(parse.anyContent)(_.Mobile.Inbox):
    WithProxy: proxy ?=>
      limit.enumeration.userProfile(rateLimited):
        EnabledUser(username): u =>
          negotiateByAccept(
            renderShow(u),
            gamesForLichobile(u, GameFilter.all.name, 1)
          )

  def search(term: String) = Open: _ ?=>
    UserStr.read(term) match
      case Some(username) => Redirect(routes.User.show(username)).toFuccess
      case _ if isGrantedOpt(_.UserSearch) => Redirect(s"${routes.Mod.search}?q=$term").toFuccess
      case _ => notFound

  private def isRestricted(using ctx: Context, proxy: IsProxy) =
    // Bookmarks, direct navigation and history restores can all omit Referer.
    ctx.isAnon && (proxy.couldBeEnum || (HTTPRequest.noReferer(
      ctx.req
    ) && ctx.req.client != lila.common.ClientName.browser))

  private def renderShow(u: UserModel, status: Results.Status = Results.Ok)(using
      Context,
      IsProxy
  ): Fu[Result] =
    val showActivityAndGames = isRestricted.not && !UserId.isOfficial(u.id)
    def fetchActivity = showActivityAndGames.so(env.activity.read.recentAndPreload(u))
    if HTTPRequest.isSynchronousHttp(ctx.req)
    then
      val cost =
        if isGrantedOpt(_.UserModView) then 0
        else if env.socket.isOnline.exec(u.id) then 1
        else 2
      userShowHtmlRateLimit(rateLimited, cost = cost):
        for
          as <- fetchActivity
          nbs <- showActivityAndGames.so(env.userNbGames.forActivity(u))
          info <- env.userInfo.fetch(u, nbs, isRestricted)
          _ <- env.userInfo.preloadTeams(info)
          social <- env.socialInfo(u)
          page <- renderPage:
            lila.mon.chronoSync(lila.mon.user.segment("renderSync")):
              views.user.show.page.activity(as, info, social)
        yield status.rendered(page).withCanonical(routes.User.show(u.username))
    else
      for
        withPerfs <- env.user.perfsRepo.withPerfs(u)
        as <- fetchActivity
        snip = lila.ui.Snippet(
          div(
            attr("data-page-title") := views.user.show.page.browserTitle(
              views.user.show.page.activityTitle(u)
            )
          )(views.activity(withPerfs, as))
        )
      yield status(snip)

  def download(username: UserStr) = OpenBody:
    val user =
      meOrFetch(username).dmap(_.filter(u => u.enabled.yes || ctx.is(u) || isGrantedOpt(_.GamesModView)))
    FoundPage(user):
      views.user.download(_)

  def gamesAll(username: UserStr, page: Int) = games(username, GameFilter.all.name, page)

  def games(username: UserStr, filter: String, page: Int) =
    OpenOrScopedBody(parse.anyContent)(_.Mobile.Inbox):
      Reasonable(page):
        WithProxy: proxy ?=>
          limit.enumeration.userProfile(rateLimited):
            val isSearch = filter == GameFilter.search.name
            if filter == GameFilter.bookmark.name && !ctx.userId.contains(username.id) then fuccess(NotFound)
            else if isSearch && ctx.isAnon then
              negotiateByAccept(
                env.game.cached.nbSearchable.flatMap(count =>
                  Unauthorized.page(views.gameSearch.login(count))
                ),
                Unauthorized(jsonError("Login required"))
              )
            else
              EnabledUser(username): u =>
                val full = !isRestricted
                negotiateByAccept(
                  html = for
                    nbs <- full.so(env.userNbGames.forGames(u))
                    filters = lila.app.mashup.GameFilterMenu(u, nbs, filter, ctx.isAuth)
                    pag <- full.so(
                      env.gameHistory(user = u, nbs = nbs.some, filter = filters.current, page = page)
                    )
                    _ <- lightUserApi.preloadMany(pag.currentPageResults.flatMap(_.userIds))
                    _ <- env.tournament.cached.nameCache.preloadMany:
                      pag.currentPageResults.flatMap(_.tournamentId).map(tid => tid -> ctx.lang)
                    _ <- env.swiss.cache.name.preloadMany:
                      pag.currentPageResults.flatMap(_.swissId)
                    res <-
                      if HTTPRequest.isSynchronousHttp(ctx.req) then
                        for
                          info <- env.userInfo.fetch(u, nbs, restricted = !full, withBlog = !isSearch)
                          _ <- env.team.cached.lightCache.preloadMany(info.teamIds)
                          social <- env.socialInfo(u)
                          searchForm = (filters.current == GameFilter.search).option(
                            lila.app.mashup.GameFilterMenu.searchForm(userGameSearch, filters.current)
                          )
                          res <- Ok.page:
                            views.user.show.page.games(info, pag, filters, searchForm, social)
                        yield res
                      else Ok.snip(views.user.show.gamesContent(u, nbs, pag, filters, filter)).toFuccess
                  yield res.withCanonical(routes.User.games(u.username, filters.current.name)),
                  json = gamesForLichobile(u, filter, page)
                )

  private def EnabledUser(
      username: UserStr
  )(f: UserModel => Fu[Result])(using ctx: Context, proxy: IsProxy): Fu[Result] =
    if username.id.isGhost
    then
      negotiate(
        Ok.page(views.user.show.page.deleted(false)),
        notFoundJson("Deleted user")
      )
    else
      def notFound(canCreate: Boolean) = negotiate(
        NotFound.page(views.user.show.page.deleted(canCreate)),
        NotFound(jsonError("No such player, or account closed"))
      )
      meOrFetch(username).flatMap:
        case None if username.id.is(UserId("me")) => authenticationFailed
        case None =>
          lila.api.AnySearch
            .allowFallback(ctx.isAuth, proxy, HTTPRequest.referer(ctx.req), baseUrl)
            .so(env.api.anySearch.redirect(username.value))
            .flatMap:
              case Some(url) => Redirect(url).toFuccess
              case None if isGrantedOpt(_.AccountInfo) => ctx.useMe(modC.searchTerm(username.value))
              case None => notFound(true)
        case Some(u) if u.enabled.yes || isGrantedOpt(_.AccountInfo) => f(u)
        case u => notFound(u.isEmpty)

  def showMini(username: UserStr) = Open:
    Found(env.user.api.withPerfs(username)): user =>
      ctx.userId
        .so(relationApi.fetchRelation(_, user.id))
        .flatMap: relation =>
          if user.enabled.yes || isGrantedOpt(_.AccountInfo)
          then
            (
              ctx.userId.so(relationApi.fetchBlocks(user.id, _)),
              ctx.userId.traverse(env.game.crosstableApi(user.id, _)),
              ctx.isAuth.so(env.pref.api.followable(user.id)),
              ctx.useMe(env.clas.api.clas.realName(user.id))
            ).flatMapN: (blocked, crosstable, followable, realName) =>
              negotiate(
                html = for
                  pov <- ctx.isnt(user).so(env.round.currentlyPlaying.exec(user.user.id))
                  ping = env.socket.isOnline.exec(user.id).so(env.socket.getLagRating(user.id))
                  snip <- Ok.snip:
                    views.user.mini(user, pov, blocked, followable, relation, ping, crosstable, realName)
                yield if ctx.isAuth then snip.hasPersonalData else snip.headerCacheSeconds(5),
                json =
                  import lila.game.JsonView.given
                  Ok:
                    Json.obj(
                      "crosstable" -> crosstable,
                      "perfs" -> lila.user.JsonView.perfsJson(user.perfs)
                    )
              )
          else Ok(views.user.bits.miniClosed(user.user, relation))

  def online = Anon:
    val max = 50
    negotiateJson:
      env.user.cached.getTop50Online.map: users =>
        Ok:
          Json.toJson:
            users
              .take(getInt("nb").fold(10)(_.min(max)))
              .map: u =>
                env.user.jsonView.full(u.user, u.perfs.some, withProfile = true)

  def ratingHistory(@annotation.unused username: UserStr) = Open:
    fuccess(Ok("[]").as(JSON))

  private def userGames(
      u: UserModel,
      filterName: String,
      page: Int
  )(using ctx: BodyContext[?]): Fu[Paginator[lila.app.mashup.GameHistoryEntry]] =
    limit.userGames(
      ctx.ip,
      fuccess(Paginator.empty[lila.app.mashup.GameHistoryEntry]),
      cost = page,
      msg = s"on ${u.username}"
    ):
      lila.mon.http.userGamesCost.increment(page.toLong)
      for
        pag <- env.gameHistory(user = u, nbs = none, filter = GameFilter(filterName), page = page)
        _ <- env.tournament.cached.nameCache.preloadMany:
          pag.currentPageResults.flatMap(_.tournamentId).map(_ -> ctx.lang)
        _ <- lightUserApi.preloadMany(pag.currentPageResults.flatMap(_.userIds))
      yield pag

  def list = OpenOrScoped(_.Mobile.Inbox):
    val correspondence = get("mode").contains("correspondence")
    val puzzleMode = get("mode").contains("puzzle")
    val variant =
      get("variant").flatMap(lila.core.rank.RankTrackId.from).getOrElse(lila.core.rank.RankTrackId.xiangqi)
    val track = lila.core.rank.RankTrackId.forMode(lila.core.rank.RankTrackId.live(variant), correspondence)
    negotiateByAccept(
      html = for
        puzzles <- Option.when(puzzleMode)(100).traverse(env.user.xiangqiRankingApi.topPuzzles)
        leaderboards <- lila.xiangqi.VariantPolicy.main
          .filterNot(_ => puzzleMode)
          .map(lila.core.rank.RankTrackId.of)
          .map(lila.core.rank.RankTrackId.forMode(_, correspondence))
          .traverse: discipline =>
            for
              entries <- env.user.xiangqiRankingApi.top(100, discipline)
              personal <- ctx.user.traverse(env.user.xiangqiRankingApi.personal(_, entries, discipline))
            yield (discipline, entries, personal)
        rankedIds = leaderboards.flatMap: (_, entries, personal) =>
          entries.map(_.user.id) ::: personal.collect { case XiangqiPersonalRank.Ranked(_, entry) =>
            entry.user.id
          }.toList
        rankedUsers <- env.user.repo.byIds((rankedIds ::: puzzles.toList.flatten.map(_.user.id)).distinct)
        other <- (!puzzleMode).so(env.user.variantStats.leaders)
        flags = rankedUsers.flatMap(u => u.profile.flatMap(_.flag).map(u.id -> _)).toMap
        presence = env.lobby.socket.counters
        online <- env.user.api.listWithPerfs(presence.onlineIds, includeClosed = false)
        sorted = online
          .sortBy(_.perfs.xiangqiRank.fold(Int.MinValue)(_.score.value))(using Ordering.Int.reverse)
        page <- renderPage:
          views.user.list(sorted, presence.anonymous, leaderboards, puzzles, flags, other)
      yield Ok.rendered(page),
      json = leaderboardJson(track, puzzleMode)
    )

  def apiList = Anon:
    val correspondence = get("mode").contains("correspondence")
    val variant =
      get("variant").flatMap(lila.core.rank.RankTrackId.from).getOrElse(lila.core.rank.RankTrackId.xiangqi)
    val track = lila.core.rank.RankTrackId.forMode(lila.core.rank.RankTrackId.live(variant), correspondence)
    leaderboardJson(track, get("mode").contains("puzzle"))

  private def leaderboardJson(track: lila.core.rank.RankTrackId, puzzles: Boolean) =
    if puzzles then
      env.user.xiangqiRankingApi
        .topPuzzles(100)
        .map: entries =>
          JsonOk(Json.obj("puzzle" -> entries.map(env.user.jsonView.lightPerfIsOnline)))
    else
      env.user.xiangqiRankingApi
        .top(100, track)
        .map: entries =>
          JsonOk(
            Json.obj(
              lila.core.rank.RankTrackId.live(track).value -> entries.map(env.user.jsonView.lightRankIsOnline)
            )
          )

  def top(@annotation.unused perfKey: PerfKey, @annotation.unused page: Int) = Open:
    fuccess(Redirect(routes.User.list))

  def topNbApi(nb: Int, @annotation.unused perfKey: PerfKey) = Anon:
    env.user.xiangqiRankingApi.top(nb.atLeast(0).atMost(100)).map(topNbJson)

  private def topNbJson(users: Seq[LightRank]) =
    Ok(Json.obj("users" -> users.map(env.user.jsonView.lightRankIsOnline)))

  def mod(username: UserStr) = Secure(_.UserModView) { ctx ?=> _ ?=>
    modZoneOrRedirect(username)
  }

  protected[controllers] def modZoneOrRedirect(username: UserStr)(using
      ctx: Context,
      me: Me
  ): Fu[Result] =
    if HTTPRequest.isEventSource(ctx.req) then renderModZone(username)
    else modC.redirect(username)

  private def modZoneSegment(fu: Fu[Frag], name: String, user: UserModel): Source[Frag, ?] =
    Source.futureSource:
      fu.monSuccess(lila.mon.mod.zoneSegment(name))
        .logFailure(lila.mod.logger, e => s"zoneSegment $name ${user.id} $e")
        .map(Source.single)

  protected[controllers] def loginsTableData(
      user: UserModel,
      userLogins: UserLogins,
      max: Int
  )(using Context): Fu[UserLogins.TableData[UserWithModlog]] =
    val familyUserIds = user.id :: userLogins.otherUserIds
    for
      ((notes, bans), othersWithEmail) <-
        isGrantedOpt(_.ModNote)
          .so(
            env.user.noteApi
              .byUsersForMod(familyUserIds)
              .logTimeIfGt(s"${user.username} noteApi.forMod", 2.seconds)
          )
          .zip(env.playban.api.bansOf(familyUserIds).logTimeIfGt(s"${user.username} playban.bans", 2.seconds))
          .zip(lila.security.UserLogins.withMeSortedWithEmails(env.user.repo, user, userLogins))
      otherUsers <- env.user.perfsRepo.withPerfs(othersWithEmail.others.map(_.user))
      otherUsers <- env.mod.logApi.withModlogs(otherUsers)
      others = othersWithEmail.withUsers(otherUsers)
    yield UserLogins.TableData(userLogins, others, notes, bans, max)

  protected[controllers] def renderModZone(username: UserStr)(using ctx: Context, me: Me): Fu[Result] =
    env.report.api.inquiries
      .ofModId(me)
      .zip(env.user.api.withPerfsAndEmails(username).orFail(s"No such user $username"))
      .flatMap { case (inquiry, WithPerfsAndEmails(user, emails)) =>
        import views.mod.user as ui
        import lila.ui.ScalatagsExtensions.{ emptyFrag, given }
        given lila.mod.IpRender.RenderIp = env.mod.ipRender.apply

        val nbOthers = getInt("nbOthers") | 100

        val timeline = isGranted(_.AccountInfo).so[Fu[Frag]]:
          env.api.modTimeline
            .load(user, withPlayBans = true)
            .map: tl =>
              if inquiry.exists(_.isPlay)
              then views.mod.timeline.renderPlay(tl)
              else views.mod.timeline.renderGeneral(tl)
            .map(lila.mod.ui.mzSection("timeline")(_))

        val plan =
          isGranted(_.Admin).so(
            env.plan.api
              .recentChargesOf(user)
              .map(views.user.mod.plan(user))
              .dmap(_ | emptyFrag)
          ): Fu[Frag]

        val student = isGranted(_.AccountInfo).so:
          env.clas.api.student.findManaged(user).map2(views.user.mod.student).dmap(~_)

        val reportLog = isGranted(_.SeeReport).so:
          for
            reports <- env.report.api.by(user, Max(30))
            _ <- lightUserApi.preloadMany(reports.flatMap(_.userIds))
          yield ui.reportLog(user, reports)

        val prefs = isGranted(_.CheatHunter).so:
          env.pref.api
            .get(user)
            .map: prefs =>
              ui.prefs(user, prefs.hasKeyboardMove, prefs.hasVoice)

        val appeal = isGranted(_.Appeals).so:
          env.appeal.api.latestBy(user).mapz(views.appeal.ui.modSection(lila.mod.ui.mzSection("appeal")))

        val rageSit = isGranted(_.CheatHunter).so:
          env.playban.api
            .rageSitOf(user.id)
            .zip(env.playban.api.bans(user.id))
            .map(ui.showRageSitAndPlaybans)

        val actions =
          for flags <- env.user.repo.closedFlags(user)
          yield ui.actions(user, emails, flags, env.mod.presets.getPmPresets)

        val userLoginsFu = env.security.userLogins(user, nbOthers)
        val othersAndLogins = for
          userLogins <- userLoginsFu
          appeals <- env.appeal.api.byUserIds(user.id :: userLogins.otherUserIds)
          data <- loginsTableData(user, userLogins, nbOthers)
          render = () => views.user.mod.otherUsers(user, data, appeals)
        yield (render, data)

        val otherUsers = isGranted(_.ViewPrintNoIP).so[Fu[Frag]]:
          othersAndLogins.map(_._1())

        val identification = (isGranted(_.AccountInfo) || isGranted(_.ViewPrintNoIP)).so:
          for
            logins <- userLoginsFu
            others <- othersAndLogins
          yield views.user.mod.identification(logins, others._2.othersPartiallyLoaded)

        val kaladin = isGranted(_.MarkEngine).so:
          env.irwin.kaladinApi.get(user).map(_.flatMap(_.response).so(views.irwin.kaladin.report))

        val irwin = isGranted(_.MarkEngine).so:
          env.irwin.irwinApi.reports.withPovs(user).mapz(views.irwin.report)

        val assess = isGranted(_.MarkEngine)
          .so(env.mod.assessApi.getPlayerAggregateAssessmentWithGames(user.id))
          .flatMapz: as =>
            lightUserApi
              .preloadMany(as.games.flatMap(_.userIds))
              .inject(ui.assessments(user, as))

        val oauthTokens = isGranted(_.AccountInfo).so:
          env.oAuth.tokenApi.modRelevantTokens(user.id).map(views.user.mod.oauthTokens)

        val teacher = isGranted(_.AccountInfo).so:
          env.clas.api.clas.countOf(user).map(ui.teacher(user))

        given EventSource.EventDataExtractor[Frag] = EventSource.EventDataExtractor[Frag](_.render)
        Ok.chunked:
          Source
            .single(ui.menu)
            .merge(modZoneSegment(actions, "actions", user))
            .merge(modZoneSegment(reportLog, "reportLog", user))
            .merge(modZoneSegment(timeline, "timeline", user))
            .merge(modZoneSegment(plan, "plan", user))
            .merge(modZoneSegment(student, "student", user))
            .merge(modZoneSegment(teacher, "teacher", user))
            .merge(modZoneSegment(prefs, "prefs", user))
            .merge(modZoneSegment(appeal, "appeal", user))
            .merge(modZoneSegment(rageSit, "rageSit", user))
            .merge(modZoneSegment(otherUsers, "others", user))
            .merge(modZoneSegment(identification, "identification", user))
            .merge(modZoneSegment(kaladin, "kaladin", user))
            .merge(modZoneSegment(irwin, "irwin", user))
            .merge(modZoneSegment(assess, "assess", user))
            .merge(modZoneSegment(oauthTokens, "oauthTokens", user))
            .via(EventSource.flow)
            .log("User.renderModZone")
        .as(ContentTypes.EVENT_STREAM)
          .noProxyBuffer
      }

  protected[controllers] def renderModZoneActions(username: UserStr)(using Context, Me) =
    env.user.api
      .withPerfsAndEmails(username)
      .orFail(s"No such user $username")
      .flatMap:
        case WithPerfsAndEmails(user, emails) =>
          for flags <- env.user.repo.closedFlags(user)
          yield Ok.snip:
            views.mod.user.actions(user, emails, flags, env.mod.presets.getPmPresets)

  def writeNote(username: UserStr) = AuthBody { ctx ?=> me ?=>
    bindForm(lila.user.UserForm.note)(
      err => BadRequest(err.errors.toString).toFuccess,
      data =>
        doWriteNote(username, data): user =>
          if getBool("inquiry") && isGranted(_.ModNote) then
            Ok.snipAsync:
              env.user.noteApi.toUserForMod(user.id).map {
                views.mod.inquiryUi.noteZone(user, _)
              }
          else
            Ok.snipAsync:
              env.user.noteApi.getForMyPermissions(user).map {
                views.user.noteUi.zone(user, _)
              }
    )
  }

  def apiReadNote(username: UserStr) = Scoped(_.Note.Write) { _ ?=> me ?=>
    Found(meOrFetch(username)):
      env.user.noteApi
        .getForMyPermissions(_)
        .flatMap:
          lila.user.JsonView.notes(_)(using lightUserApi)
        .map(JsonOk)
  }

  def apiWriteNote(username: UserStr) = ScopedBody(_.Note.Write) { ctx ?=> me ?=>
    bindForm(lila.user.UserForm.apiNote)(
      doubleJsonFormError,
      data => doWriteNote(username, data)(_ => jsonOkResult)
    )
  }

  private def doWriteNote(
      username: UserStr,
      data: lila.user.UserForm.NoteData
  )(f: UserModel => Fu[Result])(using Context, Me) =
    Found(meOrFetch(username)): user =>
      val isMod = data.mod && isGranted(_.ModNote)
      for
        _ <- env.user.noteApi.write(user.id, data.text, isMod, dox = isMod && data.dox)
        result <- f(user)
      yield result

  def deleteNote(id: String) = AuthOrScoped(_.Mobile.Inbox) { ctx ?=> me ?=>
    Found(env.user.noteApi.byId(id)): note =>
      (note.isFrom(me) && !note.mod).so:
        env.user.noteApi
          .delete(note._id)
          .flatMap(_ => negotiate(Redirect(routes.User.show(note.to).url + "?note"), jsonOkResult))
  }

  def setDoxNote(id: String, dox: Boolean) = Secure(_.Admin) { ctx ?=> _ ?=>
    Found(env.user.noteApi.byId(id)): note =>
      note.mod.so:
        env.user.noteApi.setDox(note._id, dox).inject(Redirect(routes.User.show(note.to).url + "?note"))
  }

  def opponents = AuthOrScoped(_.Follow.Read) { ctx ?=> me ?=>
    val user = meOrFetch(getUserStr("u")).map(_.filter(u => ctx.is(u) || isGrantedOpt(_.BoostHunter)))
    Found(user): user =>
      for
        usersAndGames <- env.game.favoriteOpponents(user.id)
        withPerfs <- env.user.api.listWithPerfs(usersAndGames._1F, includeClosed = false)
        ops = withPerfs.toList.zip(usersAndGames._2F)
        followables <- env.pref.api.followables(ops.map(_._1.id))
        relateds <-
          ops
            .zip(followables)
            .sequentially { case ((u, nb), followable) =>
              relationApi
                .fetchRelation(user.id, u.id)
                .map:
                  lila.relation.Related(u, nb.some, followable, _)
            }
        page <- renderPage(views.relation.opponents(user, relateds))
      yield Ok.rendered(page)
  }

  def perfStat(username: UserStr, perfKey: PerfKey) = Open:
    if perfKey != PerfKey.puzzle then fuccess(Redirect(routes.User.show(username)))
    else
      WithProxy:
        limit.enumeration.userProfile(rateLimited):
          val canCompute = req.client.isHuman && ctx.isAuth
          Found(env.perfStat.api.data(username, perfKey, computeIfNeeded = canCompute)): data =>
            negotiate(
              Ok.async(fuccess(views.user.perfStatPage(data, none))),
              JsonOk(env.perfStat.jsonView(data))
            )

  def autocomplete = OpenOrScoped(): ctx ?=>
    NoTor:
      if getBool("exists") then
        val name = get("term").orZero
        env.security.forms.signup.firstUsernameError(name) match
          case Some(error) => BadRequest(jsonError(error))
          case None => UserStr.read(name).so(env.user.repo.existsSec).map(JsonOk)
      else
        get("term")
          .flatMap(UserSearch.read)
          .fold(BadRequest("No search term provided").toFuccess): term =>
            for
              userIds <- (get("tour"), get("swiss"), get("team")) match
                case (Some(tourId), _, _) =>
                  env.tournament.playerRepo.searchPlayers(TourId(tourId), term, 10)
                case (_, Some(swissId), _) =>
                  env.swiss.api.searchPlayers(SwissId(swissId), term, 10)
                case (_, _, Some(teamId)) =>
                  val viewer = ctx.myId.ifTrue(ctx.fullAuthOrScope(_.Team.Read))
                  env.team.api.searchMembersAs(TeamId(teamId), term, 10, viewer)
                case _ =>
                  ctx.me.ifTrue(getBool("friend") && ctx.fullAuthOrScope(_.Follow.Read)) match
                    case Some(follower) =>
                      env.relation.api.searchFollowedBy(follower, term, 10).flatMap { userIds =>
                        val remaining = 10 - userIds.length
                        if remaining > 0 then
                          env.user.cached.userIdsLike(term).map { extraUserIds =>
                            userIds ++ (extraUserIds.diff(userIds)).take(remaining)
                          }
                        else fuccess(userIds)
                      }
                    case None if getBool("teacher") =>
                      env.user.repo.userIdsLikeWithRole(term, lila.core.perm.Permission.Teacher.dbKey)
                    case None =>
                      for
                        found <- env.user.cached.userIdsLike(term)
                        closed <- isGrantedOpt(_.AccountInfo).so(env.user.repo.userIdsLikeClosed(term))
                      yield found ::: closed
              result <-
                if getBool("names") then
                  for users <- lightUserApi.asyncMany(userIds)
                  yield Json.toJson(users.flatMap(_.map(_.name)))
                else if getBool("object") then
                  for users <- lightUserApi.asyncMany(userIds)
                  yield Json.obj:
                    "result" -> JsArray(users.collect { case Some(u) =>
                      lila.common.Json.lightUser
                        .write(u)
                        .add("online" -> env.socket.isOnline.exec(u.id))
                    })
                else fuccess(Json.toJson(userIds))
            yield JsonOk(result)

  def ratingDistribution(
      @annotation.unused perfKey: PerfKey,
      @annotation.unused username: Option[UserStr] = None
  ) = Open:
    fuccess(Redirect(routes.User.list))

  def redirect(path: String) = Open:
    staticRedirect(path) |
      UserStr.read(path).so(tryRedirect).getOrElse(notFound)

  def tryRedirect(username: UserStr)(using Context): Fu[Option[Result]] =
    meOrFetch(username).map:
      _.filter(_.enabled.yes || isGrantedOpt(_.SeeReport)).map: user =>
        Redirect(routes.User.show(user.username))
