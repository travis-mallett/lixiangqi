package lila.user
package ui

import lila.core.perf.UserWithPerfs
import lila.core.rank.RankTrackId
import lila.core.rank.RankScore.*
import lila.core.user.{ FlagCode, LightPerf, LightRank }
import lila.rating.UserPerfsExt.*
import lila.ui.*

import ScalatagsTemplate.{ *, given }

final class UserList(helpers: Helpers, bits: UserBits):
  import helpers.{ *, given }

  def page(
      online: List[UserWithPerfs],
      anonymous: Int,
      leaderboards: List[(RankTrackId, List[LightRank], Option[XiangqiPersonalRank])],
      puzzles: Option[List[LightPerf]],
      flags: Map[UserId, FlagCode],
      other: List[(lila.xiangqi.GameVariant, List[(lila.core.LightUser, lila.core.variantStats.Stats)])]
  )(using ctx: Context) =
    val currentMode =
      if puzzles.isDefined then "puzzle"
      else if leaderboards.headOption.exists(board => RankTrackId.isCorrespondence(board._1)) then
        "correspondence"
      else ""
    Page(trans.site.leaderboard.txt())
      .css("user.list")
      .css("bits.slist")
      .flag(_.fullScreen)
      .graph(
        title = trans.site.leaderboard.txt(),
        url = routeUrl(routes.User.list),
        description = trans.web.userTheNativeXiangqiRankLeaderboardFrom1.txt()
      ):
        main(cls := "page-menu")(
          bits.communityMenu("leaderboard"),
          div(cls := "community page-menu__content box box-pad")(
            st.section(cls := "community__online")(
              h2(trans.site.onlinePlayers()),
              ol(cls := "user-top")(
                online.map: u =>
                  li(
                    playerLink(u.light, u.profileOrDefault.flag),
                    u.perfs.xiangqiRankCode.map(code => span(cls := "rank")(code.value))
                  )
              ),
              p(cls := "community__anonymous")("+", anonymous.localize, " ", trans.site.anonymous())
            ),
            div(cls := "community__leaders")(
              h2(trans.site.leaderboard()),
              st.nav(cls := "leaderboard-modes", aria.label := trans.site.gameMode.txt())(
                List(
                  "" -> trans.site.livePlay,
                  "correspondence" -> trans.site.correspondence,
                  "puzzle" -> trans.site.puzzles
                ).map: (mode, label) =>
                  a(
                    href := (routes.User.list.url + (if mode.isEmpty then "" else s"?mode=$mode")),
                    attr("aria-current") := (if mode == currentMode then "page" else "false")
                  )(label())
              ),
              div(cls := "leaderboards")(
                puzzles.map: entries =>
                  st.section(cls := "leaderboard", id := "puzzle")(
                    h3(iconTag(Icon.Target), " ", trans.site.puzzles()),
                    ol(cls := "user-top")(
                      entries.zipWithIndex.map: (entry, index) =>
                        li(
                          st.value := (index + 1),
                          cls := ctx.user.exists(_.id == entry.user.id).option("is-me")
                        )(
                          span(cls := "place")(index + 1),
                          playerLink(entry.user, flags.get(entry.user.id)),
                          ctx.pref.showRatings.option(span(cls := "rating")(entry.rating))
                        )
                    ),
                    p(cls := "leaderboard__footer")(
                      trans.puzzle.leaderboardMinimum(XiangqiRankingApi.minimumPuzzles)
                    )
                  ),
                leaderboards.map((track, entries, personal) => leaderboard(track, entries, personal, flags))
              ),
              puzzles.isEmpty.option(
                st.section(cls := "other-variant-leaders")(
                  div(cls := "other-variant-leaders__box")(
                    h2(
                      iconTag(Icon.List)(aria.hidden := true),
                      trans.site.otherVariants(),
                      VariantStatsUi(helpers).leaderboardHelp
                    ),
                    st.table(cls := "slist")(
                      tbody(other.map: (variant, entries) =>
                        tr(attr("data-variant-leaders") := variant.key)(
                          th(VariantStatsUi(helpers).variantLink(variant)),
                          td(entries.zipWithIndex.map: (entry, index) =>
                            span(
                              cls := "other-variant-leaders__entry",
                              attr("data-estimate") := ctx.pref.showRatings
                                .option(entry._2.estimate.displayed.get.toString)
                            )(
                              span(cls := "rank")(index + 1),
                              " ",
                              lightUserLink(entry._1)(),
                              " ",
                              ctx.pref.showRatings.option(strong(entry._2.estimate.displayed.get))
                            ))
                        ))
                    )
                  )
                )
              )
            )
          )
        )

  private def playerLink(user: lila.core.LightUser, flag: Option[FlagCode])(using Context) =
    lightUserLink(user)(
      flag.map: code =>
        img(cls := "flag", src := assetUrl(s"flags/${code.value}.webp"), alt := "", aria.hidden := true)
    )

  private def leaderboard(
      track: RankTrackId,
      entries: List[LightRank],
      personal: Option[XiangqiPersonalRank],
      flags: Map[UserId, FlagCode]
  )(using ctx: Context) =
    val ranked = personal.collect { case XiangqiPersonalRank.Ranked(place, entry) => place -> entry }
    val extra = ranked.filterNot((_, entry) => entries.exists(_.user.id == entry.user.id))
    def row(entry: LightRank, place: Int) =
      li(st.value := place, cls := ranked.exists(_._2.user.id == entry.user.id).option("is-me"))(
        playerLink(entry.user, flags.get(entry.user.id)),
        span(cls := "rank")(entry.rank.value),
        ctx.pref.showRatings.option(span(cls := "rating")(entry.score.value))
      )
    st.section(cls := "leaderboard", id := RankTrackId.live(track).value)(
      h3(
        span(cls := "variant-icon", aria.hidden := true)(RankTrackId.variant(track).symbol),
        " ",
        lila.core.i18n.I18nKey(RankTrackId.variant(track).nameKey)()
      ),
      ol(cls := "user-top")(
        entries.zipWithIndex.map((entry, index) => row(entry, index + 1)),
        extra.nonEmpty.option(li(cls := "leaderboard__ellipsis", aria.hidden := true)("…")),
        extra.map((place, entry) => row(entry, place))
      ),
      personal match
        case None =>
          p(cls := "leaderboard__footer")(
            a(href := s"${routes.Auth.login.url}?referrer=${ctx.req.path}")(
              trans.site.loginToSeeYourRanking()
            )
          )
        case Some(XiangqiPersonalRank.Unplayed) =>
          p(cls := "leaderboard__footer")(
            a(href := (if RankTrackId.isCorrespondence(track) then "/#home-tab-seeks"
                       else if track == RankTrackId.xiangqi then "/"
                       else s"/?variant=${track.value}"))(
              trans.site.playRatedGameToGetRanked()
            )
          )
        case _ => emptyFrag
    )

  def bots(users: List[UserWithPerfs])(using Context) =
    val title = s"${users.size} Online bots"
    val aboutLink =
      a(href := routes.Cms.lonePage(lila.core.id.CmsPageKey("bot-accounts")))(trans.web.userAboutBots.txt())
    val (featured, community) = users.partition(_.isVerified)
    Page(title)
      .css("bits.slist")
      .css("user.bot.list")
      .flag(_.fullScreen):
        main(cls := "page-menu")(
          bits.communityMenu("bots"),
          div(cls := "bots page-menu__content")(
            div(cls := "box box-pad bots__categ")(
              boxTop(h1(trans.web.userFeaturedBots.txt())),
              h3(trans.web.userTryPlayingTheseInnovativeXiangqiEnginesThese.txt()),
              div(cls := "bots__featured")(botGrid(featured))
            ),
            div(cls := "box box-pad bots__categ")(
              boxTop(h1(trans.web.userCommunityBots.txt()), aboutLink),
              h3(
                trans.web.userMoreXiangqiEnginesCreatedByTheLixiangqi.txt()
              ),
              botGrid(community)
            )
          )
        )

  private def botGrid(users: List[UserWithPerfs])(using ctx: Context) = div(cls := "bots__list")(
    users.map: u =>
      div(cls := "bots__list__entry")(
        div(cls := "bots__list__entry__head")(
          userLink(u, withTitle = false, withOnline = u.isPatron),
          u.perfs.xiangqiRankCode.map: code =>
            div(cls := "bots__list__entry__rating rank")(code.value)
        ),
        u.profile
          .ifTrue(ctx.kid.no)
          .ifTrue(!u.marks.troll || ctx.is(u))
          .flatMap(_.nonEmptyBio)
          .map { bio => div(cls := "bots__list__entry__bio")(shorten(bio, 400)) },
        a(
          dataIcon := SvgIcon.Challenge,
          cls := List("bots__list__entry__play text" -> true),
          st.title := trans.challenge.challengeToPlay.txt(),
          href := s"${routes.Lobby.home}?user=${u.username}#friend"
        )(trans.site.play())
      )
  )
