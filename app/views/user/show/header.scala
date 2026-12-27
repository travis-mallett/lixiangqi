package views.user
package show

import lila.app.UiEnv.{ *, given }
import lila.app.mashup.UserInfo
import lila.user.Plan.sinceDate
import lila.web.ui.bits.splitNumber

object header:

  private def ratingHistory(info: UserInfo)(using ctx: Context) =
    import lila.core.rank.{ RankScore, RankTrackId }
    import play.api.libs.json.Json
    st.section(
      cls := "correspondence-history",
      id := "profile-rating",
      role := "tabpanel",
      attr("aria-labelledby") := "rating-tab-xiangqi"
    )(
      div(cls := "history-data", attr("hidden") := "hidden")(
        lila.xiangqi.VariantPolicy.main.flatMap: variant =>
          List("live", "correspondence").map: mode =>
            val track = RankTrackId.forMode(RankTrackId.of(variant), mode == "correspondence")
            val policy = lila.rating.RankPolicy(track)
            val perf = info.user.perfs.rank(track).filter(p => p.established && info.showHistory)
            val days = if !info.showHistory then Nil
            else
              info.rankHistory.getOrElse(
                track,
                perf.toList.flatMap(p => p.latest.map(t => t.toString.take(10) -> p.score.value))
              )
            div(
              attr("data-series") := mode,
              attr("data-variant") := variant.key,
              attr(if mode == "live" then "data-live-points" else "data-points") := Json.stringify(
                Json.toJson(
                  days.map((day, score) => Json.arr(day, score, policy.catalog.code(RankScore(score)).value))
                )
              )
            )(
              span(cls := "variant-name")(lila.core.i18n.I18nKey(variant.nameKey)())
            )
      ),
      h2(cls := "history-title")(trans.site.xiangqi()),
      lila.ui
        .RatingHistory(helpers)
        .chart(if info.showHistory then info.puzzleHistory else lila.core.history.PuzzleHistory.empty),
      div(cls := "history-other", attr("hidden") := "hidden")(
        lila.user.ui.VariantStatsUi(helpers).table(info.variantStats)
      )
    )

  private val actionMenu = lila.user.ui.UserActionMenu(helpers)

  private val dataToints = attr("data-toints")
  private val dataTab = attr("data-tab")

  private def userActionsMenu(u: User, social: UserInfo.Social)(using ctx: Context) =
    actionMenu(
      u,
      ctx
        .isnt(u)
        .so:
          views.relation.actions(
            u.light,
            relation = social.relation,
            followable = social.followable,
            blocked = social.blocked,
            messageable = social.messageable
          )
      ,
      ctx.useMe(lila.mod.canImpersonate(u.id))
    )

  private def userDom(u: User)(using ctx: Context) =
    span(
      cls := userClass(u.id, none, withOnline = !u.isPatron, withPowerTip = false),
      dataHref := userUrl(u.username)
    )(
      u.isPatron.not.so(lineIcon(u)),
      titleTag(u.title),
      u.username,
      if ctx.blind
      then s" : ${if isOnline.exec(u.id) then trans.site.online.txt() else trans.site.offline.txt()}"
      else
        userFlair(u).map: flair =>
          if ctx.isAuth then a(href := routes.Account.profile, title := trans.site.setFlair.txt())(flair)
          else flair
    )

  private def profilePicture(u: User)(using ctx: Context): Frag =
    (u.allowsProfilePicture && ctx.kid.no && (ctx.is(u) || u.pictureUrl.isDefined)).option:
      span(cls := "profile-picture")(
        u.pictureUrl.fold[Frag](span(cls := "profile-picture__initial")(u.username.value.take(1)))(url =>
          img(src := url, alt := "")
        ),
        ctx
          .is(u)
          .option(
            button(
              cls := "profile-picture__edit",
              tpe := "button",
              dataIcon := Icon.Pencil,
              ariaTitle(trans.site.editProfilePicture.txt()),
              data("pending") := u.pendingPicture
            )
          )
      )

  def apply(u: User, info: UserInfo, angle: UserInfo.Angle, social: UserInfo.Social)(using ctx: Context) =
    frag(
      div(cls := "box__top user-show__header")(
        u.patronAndColor.match
          case Some(p) =>
            h1(cls := s"user-link ${if isOnline.exec(u.id) then "online" else "offline"}")(
              profilePicture(u),
              a(href := routes.Plan.index())(patronIcon(p)),
              userDom(u)
            )
          case None => h1(profilePicture(u), userDom(u)),
        div(cls := "trophies")(
          otherTrophies(info),
          u.plan.active.option(
            a(
              href := routes.Plan.index(),
              cls := "trophy award patron icon3d",
              ariaTitle(trans.patron.patronSince.txt(showDate(u.plan.sinceDate)))
            )(patronIconChar)
          )
        ),
        u.enabled.no.option(span(cls := "closed")("CLOSED")),
        profileDetails(u, info)
      ),
      div(cls := "user-show__social")(
        div(cls := "number-menu")(
          u.noBot.option(
            a(
              href := routes.UserTournament.path(u.username, "recent"),
              cls := "nm-item",
              dataToints := u.toints
            )(
              splitNumber(trans.site.nbTournamentPoints.pluralSame(u.toints))
            )
          ),
          (info.nbSimuls > 0).option(
            a(
              href := routes.Simul.byUser(u.username),
              cls := "nm-item"
            )(
              splitNumber(trans.site.nbSimuls.pluralSame(info.nbSimuls))
            )
          ),
          (info.nbRelays > 0).option(
            a(
              href := routes.RelayTour.by(u.username),
              cls := "nm-item"
            )(
              splitNumber(trans.broadcast.nbBroadcasts.pluralSame(info.nbRelays))
            )
          ),
          a(href := routes.Study.byOwnerDefault(u.username), cls := "nm-item")(
            splitNumber(trans.site.`nbStudies`.pluralSame(info.nbStudies))
          ),
          ctx.kid.no.option(
            a(
              cls := "nm-item",
              href := routes.ForumPost.search("user:" + u.username, 1).url
            )(
              splitNumber(trans.site.nbForumPosts.pluralSame(info.nbForumPosts))
            )
          ),
          (ctx.kid.no && (info.ublog.exists(_.nbPosts > 0) || ctx.is(u))).option(
            a(
              cls := "nm-item",
              href := routes.Ublog.index(u.username)
            )(
              splitNumber(trans.ublog.blogPosts.pluralSame(info.ublog.so(_.nbPosts)))
            )
          ),
          (ctx.isAuth && ctx.isnt(u))
            .option(a(cls := "nm-item note-zone-toggle")(splitNumber(s"${social.notes.size} Notes")))
        ),
        div(
          cls := "user-actions dropdown-overflow",
          attr("data-menu") := userActionsMenu(u, social).serialize
        )
      ),
      ctx.isnt(u).option(noteUi.zone(u, social.notes)),
      isGranted(_.UserModView).option(div(cls := "mod-zone mod-zone-full none")),
      standardFlash,
      angle match
        case UserInfo.Angle.Games(Some(searchForm)) => views.gameSearch.user(u, searchForm)
        case _ =>
          div(id := "us_profile")(
            (!u.lame || ctx.is(u) || isGranted(_.AccountInfo)).option(ratingHistory(info)),
            (ctx.is(u) && u.count.game < 10 && info.rankHistory.isEmpty).option(ui.newPlayer(u))
          )
      ,
      (ctx.kid.no && info.ublog.so(_.latests).nonEmpty).option(
        div(cls := "user-show__blog ublog-post-cards")(
          info.ublog.so(_.latests).map(views.ublog.ui.card(_))
        )
      ),
      (!UserId.isOfficial(u.id)).option:
        div(cls := "angles number-menu number-menu--tabs menu-box-pop")(
          a(
            dataTab := "activity",
            cls := List(
              "nm-item to-activity" -> true,
              "active" -> (angle == UserInfo.Angle.Activity)
            ),
            href := routes.User.show(u.username)
          )(trans.activity.activity()),
          a(
            dataTab := "games",
            cls := List(
              "nm-item to-games" -> true,
              "active" -> (angle.key == "games")
            ),
            href := routes.User.gamesAll(u.username)
          )(
            trans.site.nbGames.plural(info.user.count.game, info.user.count.game.localize),
            (info.nbs.playing > 0).option(
              span(
                cls := "unread",
                title := trans.site.nbPlaying.pluralTxt(info.nbs.playing, info.nbs.playing.localize)
              )(info.nbs.playing)
            )
          )
        )
    )
