package lila.puzzle
package ui

import play.api.libs.json.*
import scalalib.paginator.Paginator

import lila.common.Json.given
import lila.core.i18n.I18nKey
import lila.ui.*

import ScalatagsTemplate.{ *, given }

final class PuzzleUi(helpers: Helpers, val bits: PuzzleBits):
  import helpers.{ *, given }

  private val themeLesson = new PuzzleThemeLessonUi(helpers)

  def course(pref: JsObject)(using ctx: Context) =
    Page(trans.site.puzzleMapTitle.txt())
      .graph(
        trans.site.puzzleMapTitle.txt(),
        trans.site.puzzleMapDescription.txt(),
        routeUrl(routes.Puzzle.course)
      )
      .css("puzzle.map")
      .csp(_.withWebAssembly)
      .i18n(_.puzzle)
      .js(
        PageModule(
          "puzzle.map",
          Json.obj(
            "pref" -> pref,
            "user" -> ctx.me.map(_.userId.value),
            "picture" -> ctx.me.flatMap(_.value.pictureUrl)
          )
        )
      )
      .hrefLangs(lila.ui.LangPath(routes.Puzzle.course)):
        main(cls := "puzzle-map", id := "puzzle-map")(
          div(cls := "box box-pad")(
            h1(trans.site.puzzleMapTitle()),
            p(trans.site.puzzleMapDescription()),
            a(href := langHref(routes.Puzzle.themes))(trans.site.xiangqiPuzzlesTitle())
          )
        )

  def show(
      puzzle: lila.puzzle.Puzzle,
      data: JsObject,
      pref: JsObject,
      settings: lila.puzzle.PuzzleSettings,
      langPath: Option[lila.ui.LangPath] = None
  )(using ctx: Context) =
    showPage(
      id = puzzle.id.value,
      pov = puzzle.color.name,
      plays = puzzle.plays,
      image = cdnUrl(
        routes.Export.puzzleThumbnail(puzzle.id, ctx.pref.boardTheme.some, ctx.pref.pieceSet.some).url
      ).some,
      data = data,
      pref = pref,
      settings = settings,
      langPath = langPath
    )

  private def showPage(
      id: String,
      pov: String,
      plays: Int,
      image: Option[lila.core.data.Url],
      data: JsObject,
      pref: JsObject,
      settings: lila.puzzle.PuzzleSettings,
      langPath: Option[lila.ui.LangPath]
  )(using ctx: Context) =
    val isStreak = data.value.contains("streak")
    val theme = langPath.flatMap(path => PuzzleTheme.findVisible(path.value.stripPrefix("/training/")))
    val landing = theme.isDefined || langPath.exists(_.value == routes.Puzzle.home.url)
    val title =
      if isStreak then "Puzzle Streak"
      else
        theme.fold(trans.site.xiangqiPuzzlesTitle.txt() + (if landing then "" else s" #$id"))(t =>
          s"${t.name.txt()} — ${trans.site.xiangqiPuzzlesTitle.txt()}"
        )
    val description = theme.fold(trans.site.xiangqiPuzzlesDescription.txt())(_.description.txt())
    Page(title)
      .css("puzzle")
      .csp(_.withWebAssembly)
      .i18n(_.puzzle, _.puzzleTheme)
      .i18nOpt(ctx.blind, _.nvui)
      .js(
        PageModule(
          "puzzle",
          Json
            .obj(
              "data" -> data,
              "pref" -> pref,
              "showRatings" -> ctx.pref.showRatings,
              "settings" -> Json.obj("difficulty" -> settings.difficulty.key).add("color" -> settings.color)
            )
            .add("themes" -> ctx.isAuth.option(bits.jsonThemes))
        )
      )
      .graph(
        OpenGraph(
          image = image,
          title = title,
          url = lila.core.data.Url(netBaseUrl.value + langPath.fold(routes.Puzzle.show(id).url)(_.value)),
          description =
            if isStreak then trans.puzzle.streakDescription.txt()
            else if landing then description
            else
              val findMove =
                if pov == "white" then trans.puzzle.findTheBestMoveForWhite.txt()
                else trans.puzzle.findTheBestMoveForBlack.txt()
              s"Lixiangqi tactic trainer: $findMove. Played by $plays players."
        )
      )
      // Individual exercises share the training UI and are reachable from their theme.
      // Keep the stable theme destinations in search instead of each random position.
      .flag(_.noRobots, !landing && !isStreak)
      .copy(primaryText =
        if landing then
          theme.fold(List(trans.site.xiangqiPuzzlesTitle, trans.site.xiangqiPuzzlesDescription))(t =>
            List(t.name, t.description)
          )
        else Nil
      )
      .hrefLangs(langPath.filter(_ => landing || isStreak))
      .headAppend(
        frag(
          theme.map(t =>
            breadcrumb(
              trans.site.xiangqiPuzzlesTitle.txt(),
              pathUrl(langHref(routes.Puzzle.themes)),
              t.name.txt()
            )
          )
        )
      )
      .flag(_.zoom)
      .flag(_.zen)
      .flag(_.crossSiteIsolation):
        bits.show.preload(
          Option.when(landing && !isStreak)(
            div(cls := "puzzle__side__theme")(
              h1(
                a(
                  cls := "puzzle__side__theme__back",
                  href := (langHref(routes.Puzzle.themes) + theme.fold("")(t => s"#${t.key.value}"))
                )(theme.fold(trans.site.xiangqiPuzzlesTitle.txt())(_.name.txt()))
              ),
              p(description)
            )
          )
        )

  def themes(
      all: PuzzleAngle.All,
      history: Option[lila.core.history.PuzzleHistory],
      stats: Option[UserPuzzleStats] = None,
      puzzleRating: Option[chess.IntRating] = None
  )(using ctx: Context) =
    Page(trans.site.xiangqiPuzzlesTitle.txt())
      .graph(
        trans.site.xiangqiPuzzlesTitle.txt(),
        trans.site.xiangqiPuzzleThemesDescription.txt(),
        routeUrl(routes.Puzzle.themes)
      )
      .css("puzzle.page")
      .js(esmInit("puzzle.themes"))
      .js(List(history.map(_ => esmInit("chart.history"))))
      .hrefLangs(lila.ui.LangPath(routes.Puzzle.themes)):
        main(cls := "page-menu puzzle-themes-page")(
          bits.pageMenu("themes", ctx.me),
          div(cls := "page-menu__content box")(
            h1(cls := "box__top")(trans.site.xiangqiPuzzlesTitle()),
            history
              .map(points =>
                div(cls := "puzzle-themes__history")(RatingHistory(helpers).puzzle(points, puzzleRating))
              ),
            standardFlash.map(div(cls := "box__pad")(_)),
            div(
              cls := "puzzle-themes",
              stats.map(s => attr("data-win-rates") := Json.stringify(s.toWinRatesJson))
            )(
              all.themes.map: section =>
                if section.name == I18nKey.puzzle.recommended then
                  frag(
                    section.categories.map(category =>
                      themeCategory(category.name, category.themes, nested = false, stats = stats)
                    )
                  )
                else
                  details(
                    cls := "puzzle-themes__section",
                    id := section.name.value,
                    attr("open") := "open"
                  )(
                    summary(cls := "puzzle-themes__section-summary")(
                      span(cls := "puzzle-themes__chevron", aria.hidden := "true"),
                      h2(section.name()),
                      stats.map: s =>
                        winRateBadge(
                          s.sectionWinRate(section.name).getOrElse(WinRate.empty),
                          "puzzle-themes__winrate--summary"
                        )
                    ),
                    div(cls := "puzzle-themes__section-body")(
                      section.categories.map(category =>
                        themeCategory(
                          category.name,
                          category.themes,
                          nested = category.name != section.name,
                          stats = stats
                        )
                      )
                    )
                  )
              ,
              themeInfo
            )
          )
        )

  private def winRateBadge(wr: WinRate, extraClass: String)(using Context): Frag =
    val pct = wr.percent
    val label = s"${trans.site.winRate.txt()}: $pct% (${wr.wins}/${wr.nb})"
    span(
      cls := (if extraClass.isEmpty then "puzzle-themes__winrate" else s"puzzle-themes__winrate $extraClass"),
      title := label,
      aria.label := label
    )(
      span(cls := "puzzle-themes__winrate-text")(s"$pct%"),
      span(
        cls := "puzzle-themes__ring",
        attr("style") := s"--progress: $pct%",
        aria.hidden := "true"
      )
    )

  private def themeInfo(using Context) =
    p(cls := "puzzle-themes__db text", dataIcon := Icon.Heart):
      trans.puzzleTheme.puzzleDownloadInformation:
        a(href := "https://database.lixiangqi.com/")("database.lixiangqi.com")

  private def themeCategory(
      cat: I18nKey,
      themes: List[PuzzleTheme.WithCount],
      nested: Boolean,
      stats: Option[UserPuzzleStats]
  )(using
      Context
  ) =
    val orderedThemes =
      if cat == I18nKey.puzzleTheme.matingMethodsByPieceType || cat == I18nKey.puzzle.mateThemes then themes
      else themes.sortBy(pt => -pt.count)
    val list = div(cls := s"puzzle-themes__list ${cat.value.replace(":", "-")}")(
      orderedThemes.map: pt =>
        val url =
          if pt.theme == PuzzleTheme.mix then routes.Puzzle.home
          else routes.Puzzle.show(pt.theme.key.value)
        val practiceUrl = (pt.count > 0).option(langHref(url))
        val hasLesson = PuzzleThemeLesson.find(pt.theme).isDefined
        val hasLearnPlaceholder =
          !hasLesson && pt.theme != PuzzleTheme.mix && cat != I18nKey.puzzle.mateThemes &&
            !PuzzleTheme.pieceTypeMates.contains(pt.theme)
        div(
          cls := List(
            "puzzle-themes__card" -> true,
            "puzzle-themes__card--has-learn" -> (hasLesson || hasLearnPlaceholder)
          ),
          id := pt.theme.key.value
        )(
          a(
            cls := "puzzle-themes__link",
            href := practiceUrl
          )(
            span(cls := "puzzle-themes__icon")(
              img(
                src := assetUrl(s"images/puzzle-themes/${pt.theme.iconFile}"),
                cls := pt.theme.iconFile.endsWith(".webp").option("puzzle-themes__illustration"),
                alt := "",
                widthA := 120,
                heightA := 72,
                attr("loading") := "lazy",
                attr("decoding") := "async"
              )
            ),
            span(
              h4(
                pt.theme.name(),
                em(cls := "puzzle-themes__count")(pt.count.localize)
              ),
              (!PuzzleTheme.pieceTypeMates.contains(pt.theme)).option(span(pt.theme.description()))
            )
          ),
          stats.map: s =>
            winRateBadge(
              s.themeWinRate(pt.theme.key).getOrElse(WinRate.empty),
              "puzzle-themes__winrate--card"
            ),
          PuzzleThemeLesson
            .find(pt.theme)
            .fold[Frag](
              frag(
                hasLearnPlaceholder.option:
                  button(
                    cls := "puzzle-themes__learn text",
                    tpe := "button",
                    disabled,
                    dataIcon := Icon.Book
                  )(
                    trans.site.learnMenu()
                  )
              )
            )(themeLesson(_, practiceUrl))
        )
    )
    if nested then
      details(cls := "puzzle-themes__group", id := cat.value, attr("open") := "open")(
        summary(cls := "puzzle-themes__category")(
          span(cls := "puzzle-themes__chevron", aria.hidden := "true"),
          h3(cat()),
          stats.map: s =>
            winRateBadge(
              s.categoryWinRate(cat).getOrElse(WinRate.empty),
              "puzzle-themes__winrate--summary"
            )
        ),
        div(cls := "puzzle-themes__group-body")(list)
      )
    else list

  def ofPlayer(query: String, user: Option[User], puzzles: Option[Paginator[Puzzle]])(using ctx: Context) =
    val title: String = (user, puzzles).tupled match
      case Some(u, pager) =>
        trans.puzzle.puzzlesFoundInUserGames.pluralTxt(pager.nbResults, pager.nbResults.localize, u.username)
      case _ => trans.puzzle.lookupOfPlayer.txt()
    Page(title)
      .flag(_.noRobots)
      .css("puzzle.page")
      .js(infiniteScrollEsmInit):
        main(cls := "page-menu")(
          bits.pageMenu("player", ctx.user),
          div(cls := "page-menu__content puzzle-of-player box box-pad")(
            form(
              action := routes.Puzzle.ofPlayer(),
              method := "get",
              cls := "form3 puzzle-of-player__form complete-parent"
            )(
              st.input(
                name := "name",
                value := query,
                cls := "form-control user-autocomplete",
                placeholder := trans.clas.lichessUsername.txt(),
                attr("aria-label") := trans.clas.lichessUsername.txt(),
                autocomplete := "off",
                dataTag := "span",
                autofocus
              ),
              submitButton(cls := "button")(trans.puzzle.searchPuzzles.txt())
            ),
            Option.when(query.trim.nonEmpty && user.isEmpty)(
              p(role := "status")(trans.site.usernameNotFound(query))
            ),
            div(cls := "puzzle-of-player__results"):
              (user, puzzles).tupled.map: (u, pager) =>
                if pager.nbResults == 0 && ctx.is(u) then p(trans.puzzle.fromMyGamesNone())
                else
                  frag(
                    p(
                      strong(
                        trans.puzzle.puzzlesFoundInUserGames
                          .plural(pager.nbResults, pager.nbResults.localize, userLink(u))
                      )
                    ),
                    div(cls := "puzzle-of-player__pager infinite-scroll")(
                      pager.currentPageResults.map { puzzle =>
                        div(cls := "puzzle-of-player__puzzle")(
                          xiangqiGroundMini(
                            fen = puzzle.fenAfterInitialMove,
                            color = puzzle.color,
                            lastMove = puzzle.line.head.value.some
                          )(
                            a(
                              cls := s"puzzle-of-player__puzzle__board",
                              href := routes.Puzzle.show(puzzle.id.value)
                            )
                          ),
                          span(cls := "puzzle-of-player__puzzle__meta")(
                            span(cls := "puzzle-of-player__puzzle__id", s"#${puzzle.id}"),
                            span(cls := "puzzle-of-player__puzzle__rating", puzzle.glicko.intRating)
                          )
                        )
                      },
                      pagerNext(pager, np => s"${routes.Puzzle.ofPlayer(u.username.value.some, np).url}")
                    )
                  )
          )
        )

  object history:
    import lila.puzzle.PuzzleHistory.{ PuzzleSession, SessionRound }

    def apply(user: User, pager: Paginator[PuzzleSession])(using ctx: Context) =
      val title =
        if ctx.is(user) then trans.puzzle.history.txt()
        else s"${user.username} ${trans.puzzle.history.txt()}"
      Page(title)
        .css("puzzle.dashboard")
        .js(infiniteScrollEsmInit):
          main(cls := "page-menu")(
            bits.pageMenu("history", user.some),
            div(cls := "page-menu__content box box-pad")(
              h1(cls := "box__top")(title),
              div(cls := "puzzle-history")(
                div(cls := "infinite-scroll")(
                  pager.currentPageResults.map(renderSession),
                  pagerNext(pager, np => routes.Puzzle.history(np, user.username.some).url)
                )
              )
            )
          )

    private def renderSession(session: PuzzleSession)(using Context) =
      div(cls := "puzzle-history__session")(
        h2(cls := "puzzle-history__session__title")(
          strong(session.angle.name()),
          momentFromNow(session.puzzles.head.round.date)
        ),
        div(cls := "puzzle-history__session__rounds")(session.puzzles.toList.reverse.map(renderRound))
      )

    private def renderRound(r: SessionRound)(using Context) =
      a(
        cls := List("puzzle-history__round" -> true, "good" -> r.round.win.yes, "bad" -> r.round.win.no),
        href := routes.Puzzle.show(r.puzzle.id.value)
      )(
        xiangqiGroundMini(r.puzzle.fenAfterInitialMove, r.puzzle.color, r.puzzle.line.head.value.some)(
          span(cls := "puzzle-history__round__puzzle")
        ),
        span(cls := "puzzle-history__round__meta")(
          span(cls := "puzzle-history__round__result")(
            if r.round.win.yes then goodTag(trans.puzzle.solved())
            else badTag(trans.puzzle.failed())
          ),
          span(cls := "puzzle-history__round__id")(s"#${r.puzzle.id}")
        )
      )
