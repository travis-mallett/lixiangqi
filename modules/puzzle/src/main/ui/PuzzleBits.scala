package lila.puzzle
package ui

import play.api.libs.json.Json

import lila.ui.*

import ScalatagsTemplate.{ *, given }
import scalalib.model.Days

final class PuzzleBits(helpers: Helpers):
  import helpers.{ *, given }

  def daily(p: lila.puzzle.Puzzle, fen: String, lastMove: String) =
    xiangqiGroundMini(fen, p.color, lastMove.some)(span)

  lazy val jsonThemes = PuzzleTheme.visible
    .collect { case t if t != PuzzleTheme.mix => t.key }
    .partition(PuzzleTheme.staticThemes.contains) match
    case (static, dynamic) =>
      Json.obj(
        "dynamic" -> dynamic.sorted(using stringOrdering).mkString(" "),
        "static" -> static.mkString(" ")
      )

  def pageMenu(active: String, user: Option[User], days: Days = Days(30))(using ctx: Context) =
    val u = user.filterNot(ctx.is).map(_.username)
    lila.ui.bits.pageMenuSubnav(
      a(href := routes.Puzzle.home)(
        trans.site.puzzles()
      ),
      a(cls := active.active("themes"), href := routes.Puzzle.themes)(
        trans.puzzle.puzzleThemes()
      ),
      a(cls := active.active("dashboard"), href := routes.Puzzle.dashboard(days, "dashboard", u))(
        trans.puzzle.puzzleDashboard()
      ),
      a(
        cls := active.active("improvementAreas"),
        href := routes.Puzzle.dashboard(days, "improvementAreas", u)
      )(
        trans.puzzle.improvementAreas()
      ),
      a(cls := active.active("strengths"), href := routes.Puzzle.dashboard(days, "strengths", u))(
        trans.puzzle.strengths()
      ),
      a(cls := active.active("history"), href := routes.Puzzle.history(1, u))(
        trans.puzzle.history()
      ),
      (ctx.isAuth && u.isEmpty).option(
        a(href := "/bookmarks?type=puzzle", dataIcon := Icon.StarOutline, cls := "text")(
          trans.site.bookmarks()
        )
      ),
      a(cls := active.active("player"), href := routes.Puzzle.ofPlayer())(
        trans.puzzle.fromMyGames()
      )
    )

  def dailyLink(daily: DailyPuzzle.WithHtml)(using Translate) = a(
    href := routes.Puzzle.daily,
    title := trans.puzzle.clickToSolve.txt()
  )(
    span(cls := "text")(trans.puzzle.puzzleOfTheDay()),
    daily.html,
    span(cls := "text")(daily.puzzle.color.fold(trans.site.whitePlays(), trans.site.blackPlays()))
  )

  object show:
    def preload(theme: Option[Frag]) =
      main(cls := "puzzle")(
        st.aside(cls := "puzzle__side")(
          div(cls := "puzzle__side__metas"),
          theme
        ),
        div(cls := "puzzle__board main-board")(chessgroundBoard),
        div(cls := "puzzle__tools"),
        div(cls := "puzzle__controls")
      )

  object dashboard:
    val baseClass = "puzzle-dashboard"
    type ThemeResults = (PuzzleTheme.Key, PuzzleDashboard.Results)

    def overview(user: User, days: Days, dash: PuzzleDashboard)(using ctx: Context) =
      val results = dash.global
      val viewing = user.some.filterNot(ctx.is).map(_.username)
      def focus(path: String, heading: Frag, entry: ThemeResults) =
        val (key, stats) = entry
        val theme = PuzzleTheme(key)
        div(cls := s"${baseClass}__focus")(
          h2(
            a(href := routes.Puzzle.dashboard(days, path, viewing))(
              heading,
              iconTag(Icon.GreaterThan)
            )
          ),
          a(cls := s"${baseClass}__practice", href := routes.Puzzle.show(key.value))(
            illustration(theme),
            span(
              strong(theme.name()),
              small(
                trans.openingTrainer.correctCount(s"${stats.firstWinPercent}%"),
                " · ",
                trans.puzzle.nbPlayed.pluralSame(stats.nb)
              )
            )
          )
        )

      frag(
        div(cls := s"${baseClass}__summary")(
          div(
            span(cls := s"${baseClass}__score")(
              trans.openingTrainer.correctCount(strong(s"${results.firstWinPercent}%"))
            ),
            small(trans.puzzle.percentSolved(s"${results.firstWins.localize}/${results.nb.localize}"))
          ),
          a(cls := s"${baseClass}__history", href := routes.Puzzle.history(1, viewing))(
            trans.puzzle.nbPlayed.plural(results.nb, strong(results.nb.localize))
          ),
          performance(results),
          results.canReplay.option(replay(user, days, PuzzleTheme.mix.key, results, primary = true)),
          (!results.canReplay && ctx.is(user)).option(
            a(cls := "button", href := routes.Puzzle.home)(trans.puzzle.continueTraining())
          )
        ),
        (dash.weakThemes.nonEmpty || dash.strongThemes.nonEmpty).option(
          div(cls := s"${baseClass}__recommendations")(
            dash.weakThemes.headOption.map(focus("improvementAreas", trans.puzzle.improvementAreas(), _)),
            dash.strongThemes.headOption.map(focus("strengths", trans.puzzle.strengths(), _))
          )
        ),
        dash.byTheme.nonEmpty.option(
          frag(
            h2(cls := s"${baseClass}__heading")(
              a(href := routes.Puzzle.themes)(trans.puzzle.puzzleThemes(), iconTag(Icon.GreaterThan))
            ),
            themeSelection(user, days, dash.mostPlayed, detailed = false)
          )
        )
      )

    def themeSelection(user: User, days: Days, themes: List[ThemeResults], detailed: Boolean = true)(using
        ctx: Context
    ) =
      div(cls := s"${baseClass}__themes")(
        themes.map: (key, results) =>
          val theme = PuzzleTheme(key)
          div(cls := s"${baseClass}__theme")(
            div(cls := s"${baseClass}__meta")(
              a(cls := s"${baseClass}__practice", href := routes.Puzzle.show(key.value))(
                illustration(theme),
                span(
                  strong(theme.name()),
                  small(trans.puzzle.nbPlayed.pluralSame(results.nb))
                )
              ),
              detailed.option(p(theme.description()))
            ),
            div(cls := s"${baseClass}__result")(
              span(trans.openingTrainer.correctCount(strong(s"${results.firstWinPercent}%"))),
              span(
                cls := s"${baseClass}__track",
                aria.hidden := "true"
              )(span(style := s"width: ${results.firstWinPercent}%"))
            ),
            performance(results),
            replay(user, days, key, results)
          )
      )

    private def illustration(theme: PuzzleTheme) =
      img(
        src := assetUrl(s"images/puzzle-themes/${theme.iconFile}"),
        alt := "",
        widthA := 80,
        heightA := 48,
        attr("loading") := "lazy",
        attr("decoding") := "async"
      )

    private def performance(results: PuzzleDashboard.Results)(using ctx: Context) =
      ctx.pref.showRatings.option(
        span(cls := s"${baseClass}__performance")(
          strong(results.performance, results.unclear.so("?")),
          " ",
          trans.site.performance()
        )
      )

    private def replay(
        user: User,
        days: Days,
        key: PuzzleTheme.Key,
        results: PuzzleDashboard.Results,
        primary: Boolean = false
    )(using ctx: Context) =
      val label = trans.puzzle.nbToReplay.pluralSame(results.unfixed)
      // The replay endpoint always serves the signed-in player's own mistakes.
      if results.canReplay && ctx.is(user) then
        a(
          cls := (if primary then "button text" else s"${baseClass}__replay text"),
          dataIcon := Icon.PlayTriangle,
          href := routes.Puzzle.replay(days, key.value)
        )(label)
      else span(cls := s"${baseClass}__replay")(label)
