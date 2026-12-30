package views.lobby

import lila.app.UiEnv.{ *, given }
import lila.core.rank.RankScore.*

object bits:

  // Adapted from WandererXII/lishogi's AGPL-3.0-or-later homepage leaderboard:
  // https://github.com/WandererXII/lishogi/blob/master/app/views/lobby/bits.scala
  // Icon colors follow https://github.com/WandererXII/lishogi/commit/6cc0e9e.
  // Lixiangqi uses its native ranking cache, user links, titles, flags, and routes.

  def homepageLeaderboard(
      leaderboard: List[lila.core.user.LightRank],
      flags: Map[UserId, lila.core.user.FlagCode],
      personal: Option[lila.user.XiangqiPersonalRank],
      showMoreLink: Boolean = true,
      track: lila.core.rank.RankTrackId = lila.core.rank.RankTrackId.xiangqi
  )(using ctx: Context) =
    val jieqi = track == lila.core.rank.RankTrackId.jieqi
    val banqi = track == lila.core.rank.RankTrackId.banqi
    val mini = track == lila.core.rank.RankTrackId.minixiangqi
    val showRatings = ctx.pref.showRatings
    val ranked = personal.collect { case lila.user.XiangqiPersonalRank.Ranked(_, entry) => entry }
    val extra = ranked.filterNot(entry => leaderboard.exists(_.user.id == entry.user.id))
    def row(entry: lila.core.user.LightRank) =
      tr(cls := ranked.exists(_.user.id == entry.user.id).option("is-me"))(
        td(cls := "lobby__leaderboard__user")(
          lightUserLink(entry.user, truncate = 18.some),
          flags
            .get(entry.user.id)
            .map(code =>
              img(
                cls := "flag",
                src := assetUrl(s"flags/${code.value}.webp"),
                alt := "",
                aria.hidden := "true"
              )
            )
        ),
        showRatings.option(td(cls := "lobby__leaderboard__rating")(entry.score.value)),
        td(cls := "lobby__leaderboard__rank")(entry.rank.value)
      )
    st.section(cls := "lobby__leaderboard lobby__box", attr("data-nosnippet").empty)(
      header(cls := "lobby__leaderboard__header")(
        a(href := routes.User.list)(
          h2(
            span(cls := "lobby__leaderboard__icon", aria.hidden := true),
            if jieqi then trans.site.jieqiLeaderboard()
            else if banqi then trans.site.banqiLeaderboard()
            else if mini then trans.site.miniXiangqiLeaderboard()
            else trans.site.leaderboard()
          )
        ),
        showMoreLink.option(a(cls := "more", href := routes.User.list)(trans.site.more(), " ›"))
      ),
      div(cls := "lobby__leaderboard__scroll")(
        table(
          colgroup(
            col(cls := "lobby__leaderboard__player-column"),
            showRatings.option(col(cls := "lobby__leaderboard__rating-column")),
            col(cls := "lobby__leaderboard__rank-column")
          ),
          thead(
            tr(
              th(cls := "lobby__leaderboard__player-heading", attr("scope") := "col")(trans.site.player()),
              showRatings.option(
                th(cls := "lobby__leaderboard__rating-heading", attr("scope") := "col")(
                  span(trans.site.rating()),
                  span(cls := "lobby__leaderboard__rating-help")(
                    button(
                      cls := "lobby__leaderboard__rating-info site-tooltip-trigger text",
                      tpe := "button",
                      dataIcon := Icon.InfoCircle,
                      attr("popovertarget") := "xiangqi-rating-help",
                      attrData("tooltip-id") := "xiangqi-rating-help",
                      attrData("tooltip-class") := "lobby__leaderboard__rating-popup-content",
                      attrData("pt-pos") := "n",
                      aria.label := trans.site.ratingHelp.txt(),
                      attr("aria-describedby") := "xiangqi-rating-help"
                    )
                  )
                )
              ),
              th(cls := "lobby__leaderboard__rank-heading", attr("scope") := "col")(
                span(trans.site.rank()),
                span(cls := "lobby__leaderboard__rating-help")(
                  button(
                    cls := "lobby__leaderboard__rating-info site-tooltip-trigger text",
                    tpe := "button",
                    dataIcon := Icon.InfoCircle,
                    attr("popovertarget") := "xiangqi-rank-help",
                    attrData("tooltip-id") := "xiangqi-rank-help",
                    attrData("tooltip-class") := "lobby__leaderboard__rating-popup-content",
                    attrData("pt-pos") := "n",
                    aria.label := trans.site.rankHelp.txt(),
                    attr("aria-describedby") := "xiangqi-rank-help"
                  )
                )
              )
            )
          ),
          tbody(
            leaderboard.map(row),
            extra.nonEmpty.option(
              tr(cls := "lobby__leaderboard__ellipsis")(td(attr("colspan") := (if showRatings then 3
                                                                               else 2))("…"))
            ),
            extra.map(row)
          )
        )
      ),
      showRatings.option(
        div(
          id := "xiangqi-rating-help",
          cls := "lobby__leaderboard__rating-popup lobby__leaderboard__rating-popup-content",
          attr("popover") := "auto",
          aria.label := trans.site.ratingHelp.txt()
        )(
          p(if jieqi || mini || banqi then trans.site.jieqiRatingExplanation()
          else frag(trans.site.zeroSumRatings())),
          ul(
            li(trans.site.sameRankWin()),
            li(trans.site.lowerRankWin()),
            li(trans.site.higherRankWin()),
            li(trans.site.drawRatingChange())
          ),
          p(cls := "lobby__leaderboard__rating-more")(
            a(href := langHref(routes.Learn.xiangqiRankings))(trans.site.learnMoreRanks())
          )
        )
      ),
      div(
        id := "xiangqi-rank-help",
        cls := "lobby__leaderboard__rating-popup lobby__leaderboard__rating-popup-content",
        attr("popover") := "auto",
        aria.label := trans.site.rankHelp.txt()
      )(
        if jieqi then frag(p(trans.site.jieqiRankExplanation()))
        else if banqi then frag(p(trans.site.banqiRankExplanation()))
        else if mini then frag(p(trans.site.miniXiangqiRankExplanation()))
        else
          frag(
            p(trans.site.rankLevels()),
            dl(
              div(dt("学"), dd(trans.site.studentRank())),
              div(dt("业"), dd(trans.site.amateurRank())),
              div(dt("专"), dd(trans.site.professionalRank()))
            ),
            p(trans.site.rankSublevels()),
            ul(
              li(trans.perfStat.fromXToY("学1-1", "学3-3")),
              li(trans.perfStat.fromXToY("业1-1", "业9-3")),
              li(trans.perfStat.fromXToY("专1-1", "专3-3"))
            ),
            p(cls := "lobby__leaderboard__rating-more")(
              a(href := langHref(routes.Learn.xiangqiRankings))(trans.site.learnMoreRanks())
            )
          )
      ),
      personal match
        case None =>
          p(cls := "lobby__leaderboard__footer")(
            a(href := s"${routes.Auth.login.url}?referrer=${ctx.req.path}")(
              trans.site.loginToSeeYourRanking()
            )
          )
        case Some(lila.user.XiangqiPersonalRank.Unplayed) =>
          p(cls := "lobby__leaderboard__footer")(
            a(href := (if jieqi || mini then s"/?variant=${track.value}"
                       else "/#pool/15+0-m90-30x3"))(
              trans.site.playRatedGameToGetRanked()
            )
          )
        case _ => emptyFrag
    )

  // Compact upcoming tournament spotlight adapted from WandererXII/lishogi's homepageSpotlight.
  def upcomingTournament(tour: lila.tournament.Tournament)(using ctx: Context) =
    a(
      href := routes.Tournament.show(tour.id),
      cls := s"lobby__tour-spotlight tour-spotlight lobby__rail-card id_${tour.id}",
      attr("data-nosnippet").empty
    )(
      iconTag(tour.spotlight.flatMap(_.iconFont).getOrElse(Icon.Trophy))(
        cls := "lobby__tour-spotlight__icon"
      ),
      span(cls := "lobby__tour-spotlight__content")(
        span(cls := "lobby__tour-spotlight__name")(tour.name()),
        tour.spotlight
          .map(_.headline)
          .filter(_.nonEmpty)
          .map(headline => span(cls := "lobby__tour-spotlight__headline")(headline)),
        span(cls := "lobby__tour-spotlight__more")(
          trans.site.nbPlayers.plural(tour.nbPlayers, tour.nbPlayers.localize),
          " • ",
          if tour.isStarted then timeRemaining(tour.finishesAt)
          else momentFromNow(tour.startsAt)
        )
      )
    )

  def showUnreadLichessMessage(using Context) =
    nopeInfo(
      cls := "unread-lichess-message",
      p(trans.site.showUnreadLichessMessage()),
      p:
        a(cls := "button button-fat", href := routes.Msg.convo(UserId.lichess)):
          trans.site.clickHereToReadIt()
    )

  def playbanInfo(ban: lila.playban.TempBan)(using Context) =
    nopeInfo(
      h1(trans.site.sorry()),
      p(trans.site.weHadToTimeYouOutForAWhile()),
      p(strong(timeRemaining(ban.endsAt))),
      h2(trans.site.why()),
      p(
        trans.site.pleasantChessExperience(),
        br,
        trans.site.goodPractice(),
        br,
        trans.site.potentialProblem()
      ),
      h2(trans.site.howToAvoidThis()),
      ul(
        li(trans.site.playEveryGame()),
        li(trans.site.tryToWin()),
        li(trans.site.resignLostGames())
      ),
      p(
        trans.site.temporaryInconvenience(),
        br,
        trans.site.wishYouGreatGames(),
        br,
        trans.site.thankYouForReading()
      )
    )

  def currentGameInfo(current: lila.app.mashup.Preload.CurrentGame)(using Context) =
    nopeInfo(
      h1(trans.site.hangOn()),
      p(trans.site.gameInProgress(strong(current.opponent))),
      br,
      br,
      a(
        cls := "text button button-fat",
        dataIcon := Icon.PlayTriangle,
        href := routes.Round.player(current.pov.fullId)
      )(
        trans.site.joinTheGame()
      ),
      br,
      br,
      "or",
      br,
      br,
      postForm(action := routes.Round.resign(current.pov.fullId))(
        button(cls := "text button button-red", dataIcon := Icon.X):
          if current.pov.game.abortableByUser then trans.site.abortTheGame() else trans.site.resignTheGame()
      ),
      br,
      p(trans.site.youCantStartNewGame())
    )

  def nopeInfo(content: Modifier*) =
    div(cls := "lobby__nope lobby__box"):
      st.section(cls := "lobby__nope__content")(content)
