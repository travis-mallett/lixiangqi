package lila.tournament
package ui

import scalalib.paginator.Paginator

import lila.ui.*

import ScalatagsTemplate.{ *, given }

final class UserTournament(helpers: Helpers, ui: TournamentUi):
  import helpers.{ *, given }

  def best(u: User, pager: Paginator[LeaderboardApi.TourEntry])(using Context) =
    page(u, s"${u.username} best tournaments", "best").js(infiniteScrollEsmInit):
      list(u, "best", pager, "BEST")

  def recent(u: User, pager: Paginator[LeaderboardApi.TourEntry])(using Context) =
    page(u, s"${u.username} recent tournaments", "recent").js(infiniteScrollEsmInit):
      list(u, "recent", pager, pager.nbResults.toString)

  def created(u: User, pager: Paginator[lila.tournament.Tournament])(using Context) =
    page(u, s"${u.username} created tournaments", "created")
      .js(infiniteScrollEsmInit):
        if pager.currentPageResults.isEmpty then emptyList(u, trans.site.tournaments())
        else
          div(cls := "tournament-list")(
            tournamentHeading(u, trans.site.tournaments()),
            table(cls := "slist")(
              thead(
                tr(
                  th(cls := "count")(pager.nbResults),
                  th(colspan := 2)(trans.site.tournaments()),
                  th(trans.site.winner()),
                  th(trans.site.players())
                )
              ),
              tbody(cls := "infinite-scroll")(
                pager.currentPageResults.map { t =>
                  tr(cls := "paginated")(
                    td(cls := "icon")(iconTag(ui.tournamentIcon(t))),
                    ui.finishedList.header(t),
                    td(momentFromNow(t.startsAt)),
                    td(cls := "winner")(
                      t.winnerId.isDefined.option(userIdLink(t.winnerId, withOnline = false))
                    ),
                    td(cls := "text", dataIcon := Icon.User)(t.nbPlayers.localize)
                  )
                },
                pagerNextTable(pager, np => routes.UserTournament.path(u.username, "created", np).url)
              )
            )
          )

  def upcoming(u: User, pager: Paginator[lila.tournament.Tournament])(using Context) =
    page(u, s"${u.username} upcoming tournaments", "upcoming"):
      if pager.currentPageResults.isEmpty then emptyList(u, trans.team.upcomingTournaments())
      else
        div(cls := "tournament-list")(
          tournamentHeading(u, trans.team.upcomingTournaments()),
          table(cls := "slist")(
            thead(
              tr(
                th(cls := "count")(pager.nbResults),
                th(colspan := 2)(trans.team.upcomingTournaments()),
                th(trans.site.players())
              )
            ),
            tbody:
              pager.currentPageResults.map: t =>
                tr(
                  td(cls := "icon")(iconTag(ui.tournamentIcon(t))),
                  ui.finishedList.header(t),
                  td(momentFromNow(t.startsAt)),
                  td(cls := "text", dataIcon := Icon.User)(t.nbPlayers.localize)
                )
          )
        )

  def chart(u: User, data: lila.tournament.LeaderboardApi.ChartData)(using Context) =
    page(u, title = s"${u.username} • ${trans.arena.tournamentStats.txt()}", path = "chart"):
      div(cls := "tournament-stats")(
        tournamentHeading(u, trans.arena.tournamentStats()),
        p(cls := "box__pad")(trans.arena.rankAvgHelp()),
        p(cls := "box__pad")(
          trans.arena.allAveragesAreX:
            a(href := "https://www.dictionary.com/e/average-vs-mean-vs-median-vs-mode")(trans.arena.medians())
        ),
        table(cls := "slist slist-pad perf-results")(
          thead(
            tr(
              th,
              th(trans.site.tournaments()),
              th(trans.arena.pointsAvg()),
              th(trans.arena.pointsSum()),
              th(trans.arena.rankAvg())
            )
          ),
          tbody(
            tr(
              th("Xiangqi"),
              td(data.result.nb.localize),
              td(data.result.points.median.fold("-")(_.toInt.toString)),
              td(data.result.points.sum.localize),
              td(data.result.rankPercentMedian.fold("-")(percent => s"$percent%"))
            )
          )
        )
      )

  private def tournamentHeading(u: User, title: Frag)(using Context) =
    boxTop(h1(userLink(u, withOnline = true), " • ", title))

  private def emptyList(u: User, title: Frag)(using Context) =
    div(cls := "box-pad")(tournamentHeading(u, title), trans.site.nothingToSeeHere())

  private def list(
      u: User,
      path: String,
      pager: Paginator[LeaderboardApi.TourEntry],
      count: String
  )(using Context) =
    if pager.currentPageResults.isEmpty then emptyList(u, trans.site.tournaments())
    else
      div(cls := "tournament-list")(
        tournamentHeading(u, trans.site.tournaments()),
        table(cls := "slist")(
          thead(
            tr(
              th(cls := "count")(count),
              th(trans.site.tournaments()),
              th(trans.site.games()),
              th(trans.site.points()),
              th(trans.site.rank())
            )
          ),
          tbody(cls := "infinite-scroll")(
            pager.currentPageResults.map { e =>
              tr(cls := List("paginated" -> true, "scheduled" -> e.tour.isScheduled))(
                td(cls := "icon")(resultIcon(e.entry.rank)),
                td(cls := "header")(
                  a(href := addQueryParam(routes.Tournament.show(e.tour.id).url, "player", u.username.value))(
                    span(cls := "name")(e.tour.name()),
                    span(cls := "setup")(
                      e.tour.clock.show,
                      " • ",
                      "Xiangqi",
                      " • ",
                      momentFromNow(e.tour.startsAt)
                    )
                  )
                ),
                td(cls := "games")(e.entry.nbGames),
                td(cls := "score")(e.entry.score),
                td(cls := "rank")(strong(e.entry.rank), " / ", e.tour.nbPlayers)
              )
            },
            pagerNextTable(pager, np => routes.UserTournament.path(u.username, path, np).url)
          )
        )
      )

  private def resultIcon(rank: lila.core.chess.Rank): Frag =
    val artwork = rank.value match
      case 1 => "gold"
      case 2 => "silver"
      case 3 => "bronze"
      case _ => "palace"
    img(cls := "result-icon", src := assetUrl(s"images/trophy/ivory-cloud-$artwork.webp"), alt := "")

  private def page(u: User, title: String, path: String)(using ctx: Context) =
    Page(title)
      .css("tournament.user")
      .wrap: body =>
        main(cls := "page-menu")(
          lila.ui.bits.pageMenuSubnav(
            a(cls := path.active("created"), href := routes.UserTournament.path(u.username, "created"))(
              trans.arena.created()
            ),
            ctx
              .is(u)
              .option(
                a(cls := path.active("upcoming"), href := routes.UserTournament.path(u.username, "upcoming"))(
                  trans.broadcast.upcoming()
                )
              ),
            a(cls := path.active("recent"), href := routes.UserTournament.path(u.username, "recent"))(
              trans.arena.recentlyPlayed()
            ),
            a(cls := path.active("best"), href := routes.UserTournament.path(u.username, "best"))(
              trans.arena.bestResults()
            ),
            a(cls := path.active("chart"), href := routes.UserTournament.path(u.username, "chart"))(
              trans.site.stats()
            )
          ),
          div(cls := "page-menu__content box")(body)
        )
