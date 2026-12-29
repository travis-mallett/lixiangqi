package views

import play.api.libs.json.{ JsString, Json }

import lila.app.UiEnv.{ *, given }
import lila.app.mashup.CatalogRecord

object xiangqi:

  private def analysisBoard =
    st.section(cls := "xiangqi-analysis-board")(
      div(id := "xiangqi-eval"),
      div(cls := "xiangqi-analysis-surface")(
        st.section(cls := "main-board xiangqi9x10")(
          div(id := "xiangqi-board", cls := "cg-wrap xiangqi9x10")
        )
      )
    )

  private def settingToggle(idValue: String, labelText: String) =
    label(cls := "xiangqi-setting-toggle", attr("for") := idValue)(
      span(labelText),
      input(id := idValue, tpe := "checkbox")
    )

  private def notationLayoutSettings(using Context) =
    div(
      cls := "xiangqi-setting-radios",
      role := "radiogroup",
      attr("aria-label") := trans.web.gameCatalogNotationLayout.txt()
    )(
      label(attr("for") := "xiangqi-notation-layout-two-column")(
        input(
          id := "xiangqi-notation-layout-two-column",
          tpe := "radio",
          name := "xiangqi-notation-layout",
          value := "two-column"
        ),
        span(trans.web.gameCatalogTwoColumnNotation.txt())
      ),
      label(attr("for") := "xiangqi-notation-layout-compact")(
        input(
          id := "xiangqi-notation-layout-compact",
          tpe := "radio",
          name := "xiangqi-notation-layout",
          value := "compact"
        ),
        span(trans.web.gameCatalogCompactNotation.txt())
      )
    )

  private def catalogSource(idValue: String, labelText: String, nested: Boolean = false) =
    label(
      cls := s"games-database__source${if nested then " nested" else ""}",
      attr("for") := s"games-source-$idValue",
      attr("data-source-item") := idValue
    )(
      input(
        id := s"games-source-$idValue",
        tpe := "checkbox",
        checked := true,
        attr("data-source") := idValue
      ),
      span(attr("data-source-count") := idValue, attr("data-source-label") := labelText)(labelText)
    )

  private def playerCatalogSource(idValue: String, sourceIds: String, labelText: String) =
    label(
      cls := "player-database__source",
      attr("for") := s"player-source-$idValue"
    )(
      input(
        id := s"player-source-$idValue",
        tpe := "checkbox",
        checked := true,
        attr("data-player-sources") := sourceIds
      ),
      span(
        attr("data-player-source-label") := labelText,
        attr("data-player-source-count") := idValue
      )(labelText)
    )

  private def eventCatalogSource(idValue: String, sourceIds: String, labelText: String) =
    label(
      cls := "player-database__source",
      attr("for") := s"event-source-$idValue"
    )(
      input(
        id := s"event-source-$idValue",
        tpe := "checkbox",
        checked := true,
        attr("data-event-sources") := sourceIds
      ),
      span(
        attr("data-event-source-label") := labelText,
        attr("data-event-source-count") := idValue
      )(labelText)
    )

  private def playerOutcome(idValue: String, titleText: String, description: String)(using Context) =
    st.article(cls := "player-database__outcome")(
      div(cls := "player-database__outcome-heading")(
        div(
          h3(titleText),
          p(description)
        ),
        strong(id := s"player-$idValue-games")("—")
      ),
      div(
        id := s"player-$idValue-bar",
        cls := "player-database__outcome-bar",
        role := "img",
        attr("aria-label") := trans.web.gameCatalogOutcomePercentages.txt(titleText)
      )(
        span(cls := "wins"),
        span(cls := "draws"),
        span(cls := "losses")
      ),
      div(cls := "player-database__outcome-legend")(
        span(cls := "wins")(strong(id := s"player-$idValue-wins")("—"), " " + trans.web.gameCatalogWin.txt()),
        span(cls := "draws")(
          strong(id := s"player-$idValue-draws")("—"),
          " " + trans.web.gameCatalogDraw.txt()
        ),
        span(cls := "losses")(
          strong(id := s"player-$idValue-losses")("—"),
          " " + trans.web.gameCatalogLoss.txt()
        )
      )
    )

  def gamesDatabase(explorerEndpoint: String, nativeWeeklyAdded: Int)(using
      ctx: Context
  ) =
    Page(trans.site.xiangqiDatabaseTitle.txt())
      .hrefLangs(lila.ui.LangPath(routes.GameCatalog.index))
      .css("xiangqi")
      .i18n(_.study, _.gameCatalog)
      .js(
        PageModule(
          "xiangqi.games",
          Json.obj(
            "analysisUrl" -> langHref(routes.UserAnalysis.index),
            "explorerEndpoint" -> explorerEndpoint,
            "nativeWeeklyAdded" -> nativeWeeklyAdded
          )
        )
      )
      .graph(
        title = trans.site.xiangqiDatabaseTitle.txt(),
        url = routeUrl(routes.GameCatalog.index),
        description = trans.site.xiangqiDatabaseDescription.txt()
      )
      .body(
        main(cls := "games-database box")(
          header(cls := "games-database__header")(
            div(cls := "games-database__intro")(
              h1(trans.site.xiangqiDatabaseTitle()),
              p(
                cls := "games-database__total",
                attr("aria-live") := "polite",
                attr("aria-atomic") := "true"
              )(
                strong(id := "games-database-total-unique")("—"),
                span(trans.web.gameCatalogTotalUniqueGames.txt())
              ),
              p(cls := "games-database__description")(
                trans.site.xiangqiDatabaseDescription()
              ),
              p(
                a(href := langHref(routes.Learn.ancientManuals))(trans.site.ancientXiangqiManuals()),
                " · ",
                a(href := langHref(routes.UserAnalysis.index))(trans.site.analysis()),
                (ctx.isAuth && ctx.kid.no).option(
                  frag(
                    " · ",
                    a(href := "/bookmarks?type=pro", cls := "text", dataIcon := Icon.StarOutline)(
                      trans.site.bookmarks()
                    )
                  )
                )
              )
            ),
            div(
              id := "games-database-weekly",
              cls := "games-database__weekly",
              title := trans.web.gameCatalogCountsNewCatalogRecordsAndLixiangqiGames.txt(),
              attr("aria-live") := "polite",
              attr("aria-atomic") := "true"
            )(
              strong(id := "games-database-weekly-count")(nativeWeeklyAdded.toString),
              span(id := "games-database-weekly-label")(
                trans.gameCatalog.catalogWeeklyAdded.pluralTxt(nativeWeeklyAdded)
              ),
              small(trans.web.gameCatalogWeeklyReset.txt())
            )
          ),
          div(cls := "games-database__layout")(
            st.aside(
              cls := "games-database__filters",
              attr("aria-label") := trans.web.gameCatalogGameSources.txt()
            )(
              h2(trans.web.gameCatalogSources.txt()),
              catalogSource("m", trans.gameCatalog.gameCatalogMasterGames.txt()),
              catalogSource("am", trans.gameCatalog.gameCatalogAncientManuals.txt()),
              label(cls := "games-database__source parent", attr("for") := "games-source-online")(
                input(
                  id := "games-source-online",
                  tpe := "checkbox",
                  checked := true,
                  attr("data-source-parent") := "online"
                ),
                span(
                  attr("data-source-count") := "online",
                  attr("data-source-label") := "DPXQ Online Games"
                )("DPXQ Online Games")
              ),
              div(cls := "games-database__source-children")(
                catalogSource("n", trans.gameCatalog.gameCatalogOnlineTournaments.txt(), nested = true),
                catalogSource("t", trans.gameCatalog.gameCatalogTopGames.txt(), nested = true),
                catalogSource("k", trans.gameCatalog.gameCatalogTopBlitzGames.txt(), nested = true),
                catalogSource("o", trans.gameCatalog.gameCatalogOtherGames.txt(), nested = true),
                catalogSource("b", trans.web.gameCatalogShortGamesFilter.txt(), nested = true),
                catalogSource("u", trans.gameCatalog.gameCatalogPlayerUploads.txt(), nested = true),
                catalogSource("w", trans.gameCatalog.gameCatalogUnassignedGames.txt(), nested = true)
              ),
              catalogSource("gd", "GDChess / 01xq"),
              catalogSource("xqd", "XQDao"),
              catalogSource("ec", "Elephantchess.io")
            ),
            st.section(
              cls := "games-database__results",
              attr("aria-label") := trans.web.gameCatalogGameRecords.txt()
            )(
              st.section(
                cls := "games-database__timeline",
                attr("aria-labelledby") := "games-database-timeline-title"
              )(
                div(cls := "games-database__timeline-header")(
                  div(
                    h2(id := "games-database-timeline-title")(trans.web.gameCatalogGameTimeline.txt()),
                    p(id := "games-database-timeline-summary")(
                      trans.web.gameCatalogLoadingTheDistributionOfMatchingGames.txt()
                    )
                  ),
                  label(cls := "games-database__timeline-unit", attr("for") := "games-database-time-unit")(
                    span(trans.web.gameCatalogTimeUnit.txt()),
                    select(id := "games-database-time-unit")(
                      option(value := "month")(trans.web.gameCatalogMonth.txt()),
                      option(value := "year", selected := true)(trans.web.gameCatalogYear.txt()),
                      option(value := "decade")(trans.web.gameCatalogDecade.txt())
                    )
                  )
                ),
                div(
                  id := "games-database-timeline-chart",
                  cls := "games-database__timeline-chart",
                  role := "img",
                  attr("aria-label") := trans.web.gameCatalogTimelineOfGamesMatchingTheCurrentSource.txt()
                ),
                p(
                  id := "games-database-timeline-empty",
                  cls := "games-database__timeline-empty",
                  attr("hidden") := true
                )(trans.web.gameCatalogNoDatedGamesMatchTheseFilters.txt())
              ),
              form(id := "games-database-search", cls := "games-database__search")(
                input(
                  id := "games-database-query",
                  tpe := "search",
                  maxlength := 100,
                  placeholder := trans.web.gameCatalogSearchPlayersEventsOpeningsPlaces.txt(),
                  attr("aria-label") := trans.web.gameCatalogSearchGames.txt()
                ),
                button(cls := "button", tpe := "submit")(trans.web.gameCatalogSearch.txt())
              ),
              div(
                id := "games-database-status",
                cls := "games-database__status",
                attr("aria-live") := "polite",
                attr("aria-atomic") := "true"
              )(trans.web.gameCatalogLoadingGames.txt()),
              div(cls := "games-database__table-wrap")(
                table(id := "games-database-table", cls := "slist games-database__table")(
                  thead(
                    tr(
                      th(
                        button(tpe := "button", attr("data-sort") := "source")(
                          trans.web.gameCatalogSource.txt()
                        )
                      ),
                      th(
                        button(tpe := "button", attr("data-sort") := "date")(trans.web.gameCatalogDate.txt())
                      ),
                      th(
                        button(tpe := "button", attr("data-sort") := "red")(
                          trans.web.gameCatalogRedPlayer.txt()
                        )
                      ),
                      th(
                        button(tpe := "button", attr("data-sort") := "black")(
                          trans.web.gameCatalogBlackPlayer.txt()
                        )
                      ),
                      th(
                        button(tpe := "button", attr("data-sort") := "result")(
                          trans.web.gameCatalogResult.txt()
                        )
                      ),
                      th(
                        button(tpe := "button", attr("data-sort") := "event")(
                          trans.web.gameCatalogEvent.txt()
                        )
                      ),
                      th(cls := "games-database__optional")(
                        button(tpe := "button", attr("data-sort") := "round")(
                          trans.web.gameCatalogRound.txt()
                        )
                      ),
                      th(cls := "games-database__optional")(
                        button(tpe := "button", attr("data-sort") := "moves")(
                          trans.web.gameCatalogMoves.txt()
                        )
                      )
                    )
                  ),
                  tbody(id := "games-database-rows")
                )
              ),
              st.nav(
                cls := "games-database__pagination",
                attr("aria-label") := trans.web.gameCatalogGamesPages.txt()
              )(
                button(id := "games-database-previous", cls := "button button-empty", tpe := "button")(
                  trans.web.gameCatalogPrevious.txt()
                ),
                span(id := "games-database-page")(trans.web.gameCatalogPage1.txt()),
                button(id := "games-database-next", cls := "button button-empty", tpe := "button")(
                  trans.web.gameCatalogNext.txt()
                )
              )
            )
          )
        )
      )

  def databasePlayer(
      explorerEndpoint: String,
      player: String,
      record: CatalogRecord,
      profile: Option[Frag] = None,
      displayName: Option[String] = None,
      canonical: Option[Call] = None
  )(using ctx: Context) =
    Page(s"${displayName.getOrElse(player)} — ${
        if profile.isDefined then trans.broadcast.directoryPlayers.txt() else "Games Database"
      }")
      .css("xiangqi")
      .css("playerDirectory")
      .js(esmInit("directoryPlayerFollow"))
      .js(Granter.opt(_.DirectoryPlayer).option(esmInit("directoryPlayerForm")))
      .css(Granter.opt(_.DirectoryPlayer).option("directoryPlayerForm"))
      .i18n(_.study, _.gameCatalog)
      .js(
        PageModule(
          "xiangqi.player",
          Json.obj(
            "explorerEndpoint" -> explorerEndpoint,
            "player" -> player,
            "animationDuration" -> ctx.pref.animationMillis,
            "moveEvent" -> ctx.pref.moveEvent,
            "highlight" -> ctx.pref.highlight
          )
        )
      )
      .graph(
        title = trans.web.gameCatalogPlayerMetadataTitle.txt(displayName.getOrElse(player)),
        url = routeUrl(canonical.getOrElse(routes.GameCatalog.player(player))),
        description = trans.web.gameCatalogPlayerMetadataDescription.txt(displayName.getOrElse(player))
      )
      .body(
        main(cls := "player-database box")(
          header(cls := "player-database__header")(
            div(
              a(cls := "player-database__back", href := langHref(routes.GameCatalog.index))(
                trans.web.gameCatalogGamesDatabase.txt()
              ),
              profile.map(_ =>
                a(cls := "pro-player-profile__back", href := routes.PlayerDirectory.index())(
                  trans.broadcast.directoryPlayers()
                )
              ),
              h1(id := "player-database-name")(record.name),
              p(id := "player-database-range", cls := "player-database__range")(
                catalogRecordRange(record)
              )
            ),
            div(
              id := "player-database-status",
              cls := "player-database__status",
              role := "status",
              attr("aria-live") := "polite",
              attr("aria-atomic") := "true"
            )(trans.web.gameCatalogLoadingPlayerStatistics.txt())
          ),
          profile,
          div(id := "player-database-content", attr("hidden") := true)(
            st.section(
              cls := "player-database__metrics",
              attr("aria-label") := trans.web.gameCatalogPlayerSummary.txt()
            )(
              st.article(
                span(trans.site.games.txt()),
                strong(id := "player-metric-games")("—"),
                small(trans.web.gameCatalogRecordedGames.txt())
              ),
              st.article(
                span(trans.web.gameCatalogScore.txt()),
                strong(id := "player-metric-score")("—"),
                small(trans.web.gameCatalogPointsWon.txt())
              ),
              st.article(
                span(trans.web.gameCatalogOpponents.txt()),
                strong(id := "player-metric-opponents")("—"),
                small(trans.web.gameCatalogDistinctOpponents.txt())
              ),
              st.article(
                span(trans.web.gameCatalogAverageRating.txt()),
                strong(id := "player-metric-rating")("—"),
                small(trans.web.gameCatalogWhenRecorded.txt())
              ),
              st.article(
                span(trans.web.gameCatalogAverageLength.txt()),
                strong(id := "player-metric-moves")("—"),
                small("half-moves")
              )
            ),
            st.section(
              cls := "player-database__results",
              attr("aria-labelledby") := "player-results-title"
            )(
              div(cls := "player-database__section-heading")(
                div(
                  h2(id := "player-results-title")(trans.web.gameCatalogResultsBySide.txt()),
                  p(trans.web.gameCatalogEveryPercentageIsFromTheSelectedPlayers.txt())
                )
              ),
              div(cls := "player-database__outcomes")(
                playerOutcome(
                  "red",
                  trans.web.gameCatalogPlayingAsRed.txt(),
                  trans.web.gameCatalogRedFirstMove.txt()
                ),
                playerOutcome(
                  "black",
                  trans.web.gameCatalogPlayingAsBlack.txt(),
                  trans.web.gameCatalogBlackResponds.txt()
                )
              )
            ),
            div(cls := "player-database__insights")(
              st.section(attr("aria-labelledby") := "player-opponents-title")(
                div(cls := "player-database__section-heading")(
                  div(
                    h2(id := "player-opponents-title")(trans.web.gameCatalogFrequentOpponents.txt()),
                    p(trans.web.gameCatalogMostCommonMatchupsAndResultsFromThis.txt())
                  )
                ),
                div(id := "player-opponents", cls := "player-database__ranked-list")
              ),
              st.section(attr("aria-labelledby") := "player-openings-title")(
                div(cls := "player-database__section-heading")(
                  div(
                    h2(id := "player-openings-title")(trans.web.gameCatalogRecordedOpenings.txt()),
                    p(trans.web.gameCatalogMostFrequentSourceSuppliedOpeningClassifications.txt())
                  )
                ),
                div(id := "player-openings", cls := "player-database__ranked-list")
              )
            ),
            st.section(
              cls := "player-database__timeline",
              attr("aria-labelledby") := "player-timeline-title"
            )(
              div(cls := "player-database__section-heading player-database__timeline-heading")(
                div(
                  h2(id := "player-timeline-title")(trans.web.gameCatalogGameTimeline.txt()),
                  p(id := "player-timeline-summary")(trans.web.gameCatalogLoadingDatedGames.txt())
                ),
                label(attr("for") := "player-timeline-unit")(
                  span(trans.web.gameCatalogTimeUnit.txt()),
                  select(id := "player-timeline-unit")(
                    option(value := "month")(trans.web.gameCatalogMonth.txt()),
                    option(value := "year", selected := true)(trans.web.gameCatalogYear.txt()),
                    option(value := "decade")(trans.web.gameCatalogDecade.txt())
                  )
                )
              ),
              div(
                id := "player-timeline-chart",
                cls := "player-database__timeline-chart",
                role := "img",
                attr("aria-label") := trans.web.gameCatalogTimelineOfThisPlayersRecordedGames.txt()
              ),
              p(id := "player-timeline-empty", attr("hidden") := true)(
                trans.web.gameCatalogNoPreciselyDatedGamesAreAvailable.txt()
              )
            ),
            st.section(
              cls := "player-database__repertoire",
              attr("aria-labelledby") := "player-repertoire-title"
            )(
              div(cls := "player-database__section-heading player-database__repertoire-heading")(
                div(
                  h2(id := "player-repertoire-title")(trans.web.gameCatalogOpeningRepertoireExplorer.txt()),
                  p(id := "player-repertoire-explanation")(
                    trans.web.gameCatalogChooseASideThenPlayMovesTo.txt()
                  )
                ),
                div(
                  cls := "player-database__side-picker",
                  role := "group",
                  attr("aria-label") := trans.web.gameCatalogPlayerSide.txt()
                )(
                  button(
                    id := "player-side-red",
                    cls := "active",
                    tpe := "button",
                    attr("aria-pressed") := "true"
                  )(trans.web.gameCatalogAsRed.txt()),
                  button(
                    id := "player-side-black",
                    tpe := "button",
                    attr("aria-pressed") := "false"
                  )(trans.web.gameCatalogAsBlack.txt())
                )
              ),
              div(cls := "player-database__explorer-layout")(
                st.section(cls := "player-database__board main-board xiangqi9x10")(
                  div(id := "player-xiangqi-board", cls := "cg-wrap xiangqi9x10")
                ),
                st.aside(cls := "player-database__explorer-panel")(
                  div(cls := "player-database__move-header")(
                    strong(trans.web.gameCatalogMoveList.txt()),
                    div(
                      button(
                        id := "player-explorer-back",
                        tpe := "button",
                        title := trans.web.gameCatalogPreviousPosition.txt(),
                        attr("aria-label") := trans.web.gameCatalogPreviousPosition.txt()
                      )("←"),
                      button(
                        id := "player-explorer-reset",
                        tpe := "button",
                        title := trans.web.gameCatalogResetPosition.txt()
                      )(trans.web.gameCatalogReset.txt())
                    )
                  ),
                  ol(
                    id := "player-explorer-moves",
                    cls := "player-database__move-list",
                    attr("data-empty-label") := trans.web.gameCatalogNoMovesPlayed.txt(),
                    attr("aria-label") := trans.web.gameCatalogExploredMoveSequence.txt()
                  ),
                  st.section(
                    id := "player-opening-explorer",
                    cls := "explorer-box sub-box",
                    attr("aria-label") := trans.web.gameCatalogPlayerOpeningExplorer.txt()
                  ),
                  button(
                    id := "player-opening-explorer-toggle",
                    tpe := "button",
                    attr("hidden") := true,
                    attr("aria-pressed") := "false"
                  )(trans.web.gameCatalogOpeningExplorer.txt())
                )
              )
            ),
            st.section(
              cls := "player-database__games",
              attr("aria-labelledby") := "player-games-title"
            )(
              div(cls := "player-database__section-heading player-database__games-heading")(
                div(
                  h2(id := "player-games-title")(trans.site.games.txt()),
                  p(id := "player-games-summary")(trans.web.gameCatalogLoadingGames.txt())
                ),
                div(
                  cls := "player-database__sources",
                  attr("aria-label") := trans.web.gameCatalogGameSources.txt()
                )(
                  playerCatalogSource("m", "m", trans.web.gameCatalogMasters.txt()),
                  playerCatalogSource("online", "n,t,k,o,b,u,w", "DPXQ Online"),
                  playerCatalogSource("gd", "gd", "GDChess / 01xq"),
                  playerCatalogSource("xqd", "xqd", "XQDao"),
                  playerCatalogSource("ec", "ec", "Elephantchess.io")
                )
              ),
              div(cls := "games-database__table-wrap")(
                table(cls := "slist games-database__table player-database__table")(
                  thead(
                    tr(
                      th(
                        button(tpe := "button", attr("data-player-sort") := "source")(
                          trans.web.gameCatalogSource.txt()
                        )
                      ),
                      th(
                        button(tpe := "button", attr("data-player-sort") := "date")(
                          trans.web.gameCatalogDate.txt()
                        )
                      ),
                      th(
                        button(tpe := "button", attr("data-player-sort") := "red")(
                          trans.web.gameCatalogRedPlayer.txt()
                        )
                      ),
                      th(
                        button(tpe := "button", attr("data-player-sort") := "black")(
                          trans.web.gameCatalogBlackPlayer.txt()
                        )
                      ),
                      th(
                        button(tpe := "button", attr("data-player-sort") := "result")(
                          trans.web.gameCatalogResult.txt()
                        )
                      ),
                      th(
                        button(tpe := "button", attr("data-player-sort") := "event")(
                          trans.web.gameCatalogEvent.txt()
                        )
                      ),
                      th(cls := "games-database__optional")(
                        button(tpe := "button", attr("data-player-sort") := "round")(
                          trans.web.gameCatalogRound.txt()
                        )
                      ),
                      th(cls := "games-database__optional")(
                        button(tpe := "button", attr("data-player-sort") := "moves")(
                          trans.web.gameCatalogMoves.txt()
                        )
                      )
                    )
                  ),
                  tbody(id := "player-games-rows")
                )
              ),
              st.nav(
                cls := "games-database__pagination",
                attr("aria-label") := trans.web.gameCatalogPlayerGamesPages.txt()
              )(
                button(id := "player-games-previous", cls := "button button-empty", tpe := "button")(
                  trans.web.gameCatalogPrevious.txt()
                ),
                span(id := "player-games-page")(trans.web.gameCatalogPage1.txt()),
                button(id := "player-games-next", cls := "button button-empty", tpe := "button")(
                  trans.web.gameCatalogNext.txt()
                )
              )
            )
          )
        )
      )

  private def catalogRecordRange(record: CatalogRecord)(using Context): Frag =
    // Some historical records only know the year or month; zero fields are placeholders.
    val dates = List(record.firstDate, record.lastDate).flatten
      .map(_.takeWhile(c => c != 'T' && c != ' ').stripSuffix("-00").stripSuffix("-00"))
      .filterNot(date => date.isEmpty || date == "0000")
      .distinct
    frag(
      trans.site.nbGames.plural(record.games, record.games.localize),
      dates.nonEmpty.option(" · " + dates.mkString("–"))
    )

  def databaseEvent(explorerEndpoint: String, event: String, record: CatalogRecord)(using ctx: Context) =
    Page(trans.web.gameCatalogEventTitle.txt(event))
      .css("xiangqi")
      .i18n(_.study, _.gameCatalog)
      .js(
        PageModule(
          "xiangqi.event",
          Json.obj(
            "explorerEndpoint" -> explorerEndpoint,
            "event" -> event,
            "animationDuration" -> ctx.pref.animationMillis,
            "moveEvent" -> ctx.pref.moveEvent,
            "highlight" -> ctx.pref.highlight
          )
        )
      )
      .graph(
        title = trans.web.gameCatalogEventMetadataTitle.txt(event),
        url = routeUrl(routes.GameCatalog.event(event)),
        description = trans.web.gameCatalogEventMetadataDescription.txt(event)
      )
      .body(
        main(cls := "player-database event-database box")(
          header(cls := "player-database__header")(
            div(
              a(cls := "player-database__back", href := langHref(routes.GameCatalog.index))(
                trans.web.gameCatalogGamesDatabase.txt()
              ),
              h1(id := "event-database-name")(record.name),
              p(id := "event-database-range", cls := "player-database__range")(
                catalogRecordRange(record)
              )
            ),
            div(
              id := "event-database-status",
              cls := "player-database__status",
              role := "status",
              attr("aria-live") := "polite",
              attr("aria-atomic") := "true"
            )(trans.web.gameCatalogLoadingEventStatistics.txt())
          ),
          div(id := "event-database-content", attr("hidden") := true)(
            st.section(
              cls := "player-database__metrics",
              attr("aria-label") := trans.web.gameCatalogEventSummary.txt()
            )(
              st.article(
                span(trans.site.games.txt()),
                strong(id := "event-metric-games")("—"),
                small(trans.web.gameCatalogCanonicalRecords.txt())
              ),
              st.article(
                span(trans.web.gameCatalogPlayers.txt()),
                strong(id := "event-metric-players")("—"),
                small(trans.web.gameCatalogDistinctCompetitors.txt())
              ),
              st.article(
                span(trans.web.gameCatalogRounds.txt()),
                strong(id := "event-metric-rounds")("—"),
                small(trans.web.gameCatalogRecordedRounds.txt())
              ),
              st.article(
                span(trans.web.gameCatalogAverageLength.txt()),
                strong(id := "event-metric-moves")("—"),
                small(trans.web.gameCatalogPliesPerGame.txt())
              ),
              st.article(
                span(trans.web.gameCatalogOpenings.txt()),
                strong(id := "event-metric-openings")("—"),
                small(trans.web.gameCatalogRecordedClassifications.txt())
              )
            ),
            st.section(
              cls := "event-database__filters",
              attr("aria-labelledby") := "event-sources-title"
            )(
              div(
                h2(id := "event-sources-title")(trans.web.gameCatalogIncludedSources.txt()),
                p(trans.web.gameCatalogTheEventOverviewStandingsAndRoundCards.txt())
              ),
              div(
                cls := "player-database__sources",
                attr("aria-label") := trans.web.gameCatalogEventGameSources.txt()
              )(
                eventCatalogSource("m", "m", trans.web.gameCatalogMasters.txt()),
                eventCatalogSource("am", "am", trans.web.gameCatalogAncientManualsShort.txt()),
                eventCatalogSource("online", "n,t,k,o,b,u,w", "DPXQ Online"),
                eventCatalogSource("gd", "gd", "GDChess / 01xq"),
                eventCatalogSource("xqd", "xqd", "XQDao"),
                eventCatalogSource("ec", "ec", "Elephantchess.io")
              )
            ),
            div(cls := "event-database__overview")(
              st.section(
                cls := "event-database__standings",
                attr("aria-labelledby") := "event-standings-title"
              )(
                div(cls := "player-database__section-heading")(
                  div(
                    h2(id := "event-standings-title")(trans.web.gameCatalogStandings.txt()),
                    p(trans.web.gameCatalogRankedBy210ScoreThen.txt())
                  )
                ),
                div(cls := "games-database__table-wrap")(
                  table(cls := "slist event-database__standings-table")(
                    thead(
                      tr(
                        th("#"),
                        th(trans.web.gameCatalogPlayer.txt()),
                        th(trans.site.games.txt()),
                        th("W"),
                        th("D"),
                        th("L"),
                        th(trans.web.gameCatalogScore.txt())
                      )
                    ),
                    tbody(id := "event-standings-rows")
                  )
                )
              ),
              st.aside(cls := "event-database__insights")(
                st.section(attr("aria-labelledby") := "event-results-title")(
                  div(cls := "player-database__section-heading")(
                    div(
                      h2(id := "event-results-title")(trans.web.gameCatalogResults.txt()),
                      p(trans.web.gameCatalogRecordedOutcomesByWinningSide.txt())
                    )
                  ),
                  div(
                    id := "event-results-bar",
                    cls := "event-database__result-bar",
                    role := "img",
                    attr("aria-label") := trans.web.gameCatalogRedWinsDrawsAndBlackWins.txt()
                  )(
                    span(cls := "red"),
                    span(cls := "draws"),
                    span(cls := "black")
                  ),
                  div(id := "event-results-legend", cls := "event-database__result-legend")
                ),
                st.section(attr("aria-labelledby") := "event-openings-title")(
                  div(cls := "player-database__section-heading")(
                    div(
                      h2(id := "event-openings-title")(trans.web.gameCatalogRecordedOpenings.txt()),
                      p(trans.web.gameCatalogMostFrequentSourceSuppliedClassifications.txt())
                    )
                  ),
                  div(id := "event-openings", cls := "player-database__ranked-list")
                ),
                st.section(attr("aria-labelledby") := "event-places-title")(
                  div(cls := "player-database__section-heading")(
                    div(
                      h2(id := "event-places-title")(trans.web.gameCatalogVenues.txt()),
                      p(trans.web.gameCatalogLocationsAttachedToEventRecords.txt())
                    )
                  ),
                  div(id := "event-places", cls := "event-database__places")
                )
              )
            ),
            st.section(
              cls := "player-database__repertoire event-database__explorer",
              attr("aria-labelledby") := "event-explorer-title"
            )(
              div(cls := "player-database__section-heading")(
                div(
                  h2(id := "event-explorer-title")(trans.web.gameCatalogEventOpeningExplorer.txt()),
                  p(trans.web.gameCatalogPlayMovesToExploreOnlyTheGames.txt())
                )
              ),
              div(cls := "player-database__explorer-layout")(
                st.section(cls := "player-database__board main-board xiangqi9x10")(
                  div(id := "event-xiangqi-board", cls := "cg-wrap xiangqi9x10")
                ),
                st.aside(cls := "player-database__explorer-panel")(
                  div(cls := "player-database__move-header")(
                    strong(trans.web.gameCatalogMoveList.txt()),
                    div(
                      button(
                        id := "event-explorer-back",
                        tpe := "button",
                        title := trans.web.gameCatalogPreviousPosition.txt(),
                        attr("aria-label") := trans.web.gameCatalogPreviousPosition.txt()
                      )("←"),
                      button(
                        id := "event-explorer-reset",
                        tpe := "button",
                        title := trans.web.gameCatalogResetPosition.txt()
                      )(trans.web.gameCatalogReset.txt())
                    )
                  ),
                  ol(
                    id := "event-explorer-moves",
                    cls := "player-database__move-list",
                    attr("data-empty-label") := trans.web.gameCatalogNoMovesPlayed.txt(),
                    attr("aria-label") := trans.web.gameCatalogExploredMoveSequence.txt()
                  ),
                  st.section(
                    id := "event-opening-explorer",
                    cls := "explorer-box sub-box",
                    attr("aria-label") := trans.web.gameCatalogEventOpeningExplorer.txt()
                  ),
                  button(
                    id := "event-opening-explorer-toggle",
                    tpe := "button",
                    attr("hidden") := true,
                    attr("aria-pressed") := "false"
                  )(trans.web.gameCatalogOpeningExplorer.txt())
                )
              )
            ),
            st.section(
              cls := "event-database__rounds",
              attr("aria-labelledby") := "event-rounds-title"
            )(
              div(cls := "player-database__section-heading")(
                div(
                  h2(id := "event-rounds-title")(trans.web.gameCatalogRounds.txt()),
                  p(id := "event-rounds-summary")(trans.web.gameCatalogLoadingRoundByRoundResults.txt())
                )
              ),
              div(id := "event-round-list", cls := "event-database__round-list")
            )
          )
        )
      )

  def threeKingdomsAnalysis()(using ctx: Context) =
    Page(s"${trans.site.threeKingdoms.txt()}: ${trans.site.analysis.txt()}")
      .flag(
        _.noRobots,
        ctx.req.queryString.keysIterator.exists(Set("game", "fen", "position", "editor", "draft")) ||
          ctx.req.path != routes.UserAnalysis.parseArg("threeKingdoms").url
      )
      .css("xiangqi")
      .i18n(_.study)
      .i18n(_.threeKingdoms)
      .js(
        PageModule(
          "xiangqi.analysis",
          Json.obj(
            "variant" -> "threeKingdoms",
            "notationStyle" -> JsString(ctx.pref.xiangqiNotationStyle(ctx.lang).key),
            "language" -> JsString(ctx.lang.code),
            "animationDuration" -> Json.toJson(ctx.pref.animationMillis),
            "moveEvent" -> Json.toJson(ctx.pref.moveEvent),
            "highlight" -> Json.toJson(ctx.pref.highlight)
          )
        )
      )
      .csp(_.withWebAssembly)
      .flag(_.zoom)
      .flag(_.crossSiteIsolation)
      .graph(
        title = s"${trans.site.threeKingdoms.txt()}: ${trans.site.analysis.txt()}",
        url = routeUrl(routes.UserAnalysis.parseArg("threeKingdoms")),
        description = trans.site.xiangqiAnalysisDescription.txt()
      )
      .body(
        main(cls := "xiangqi-page xiangqi-analysis-page xiangqi-analysis-page--three-players")(
          analysisBoard,
          st.aside(cls := "xiangqi-analysis-panel box")(
            st.section(cls := "xiangqi-engine"),
            div(cls := "xiangqi-analysis__position-status")(
              span(id := "xiangqi-status", attr("aria-live") := "polite")(
                trans.web.gameCatalogLoadingPosition.txt()
              ),
              span(
                id := "xiangqi-save-status",
                cls := "xiangqi-analysis__substatus",
                attr("aria-live") := "polite"
              )
            ),
            div(
              id := "xiangqi-moves",
              cls := "xiangqi-analysis__moves",
              attr("aria-label") := trans.web.gameCatalogMoveVariationTree.txt()
            ),
            div(
              cls := "xiangqi-analysis__nav",
              attr("aria-label") := trans.web.gameCatalogAnalysisControls.txt()
            )(
              button(
                id := "xiangqi-explorer-toggle",
                cls := "xiangqi-icon-button",
                attr("type") := "button",
                attr("hidden") := true,
                title := trans.web.gameCatalogOpeningExplorer.txt(),
                attr("aria-label") := trans.web.gameCatalogOpeningExplorer.txt(),
                attr("aria-pressed") := "false",
                dataIcon := Icon.Book
              ),
              button(
                id := "xiangqi-first",
                cls := "xiangqi-icon-button",
                attr("type") := "button",
                title := trans.web.gameCatalogFirstPosition.txt(),
                attr("aria-label") := trans.web.gameCatalogFirstPosition.txt(),
                dataIcon := Icon.JumpFirst
              ),
              button(
                id := "xiangqi-previous",
                cls := "xiangqi-icon-button",
                attr("type") := "button",
                title := trans.web.gameCatalogPreviousMove.txt(),
                attr("aria-label") := trans.web.gameCatalogPreviousMove.txt(),
                dataIcon := Icon.LessThan
              ),
              button(
                id := "xiangqi-next",
                cls := "xiangqi-icon-button",
                attr("type") := "button",
                title := trans.web.gameCatalogNextMoveInThisLine.txt(),
                attr("aria-label") := trans.web.gameCatalogNextMoveInThisLine.txt(),
                dataIcon := Icon.GreaterThan
              ),
              button(
                id := "xiangqi-last",
                cls := "xiangqi-icon-button",
                attr("type") := "button",
                title := trans.web.gameCatalogEndOfThisLine.txt(),
                attr("aria-label") := trans.web.gameCatalogEndOfThisLine.txt(),
                dataIcon := Icon.JumpLast
              ),
              button(
                id := "xiangqi-interface-settings-button",
                cls := "xiangqi-icon-button xiangqi-analysis__menu-button",
                attr("type") := "button",
                title := trans.web.gameCatalogBoardAndInterfaceSettings.txt(),
                attr("aria-label") := trans.web.gameCatalogBoardAndInterfaceSettings.txt(),
                dataIcon := Icon.Gear
              )
            )
          ),
          st.nav(
            id := "xiangqi-analysis-tabs",
            cls := "xiangqi-analysis__tabs box",
            attr("aria-label") := trans.web.gameCatalogOpenAnalyses.txt(),
            role := "tablist"
          ),
          st.section(cls := "xiangqi-analysis__underboard box")(
            div(id := "xiangqi-analysis-chart", cls := "xiangqi-analysis__chart", attr("hidden") := true)(
              canvas(
                attr("aria-label") := trans.site.computerAnalysis.txt(),
                attr("tabindex") := "0"
              )(trans.site.computerAnalysis())
            ),
            div(cls := "xiangqi-analysis__fen")(
              label(attr("for") := "xiangqi-fen")(trans.site.analysisPositionFen()),
              textarea(
                id := "xiangqi-fen",
                rows := 2,
                spellcheck := false,
                attr("aria-describedby") := "xiangqi-fen-error"
              ),
              div(cls := "xiangqi-analysis__fen-actions")(
                button(id := "xiangqi-load-fen", cls := "button", attr("type") := "button")(
                  trans.web.gameCatalogLoadPosition.txt()
                ),
                button(id := "xiangqi-copy-fen", cls := "button button-empty", attr("type") := "button")(
                  trans.web.gameCatalogCopyFEN.txt()
                ),
                button(id := "xiangqi-reset", cls := "button button-empty", attr("type") := "button")(
                  trans.web.gameCatalogStartingPosition.txt()
                )
              ),
              p(id := "xiangqi-fen-error", cls := "error", role := "alert", attr("hidden") := true)
            ),
            div(cls := "xiangqi-analysis__notation")(
              label(attr("for") := "xiangqi-notation")(trans.site.analysisRecordLabel()),
              textarea(
                id := "xiangqi-notation",
                rows := 6,
                spellcheck := false,
                attr("aria-describedby") := "xiangqi-notation-error"
              ),
              div(cls := "xiangqi-analysis__fen-actions")(
                button(id := "xiangqi-import-notation", cls := "button", attr("type") := "button")(
                  trans.web.gameCatalogLoadMoves.txt()
                ),
                button(id := "xiangqi-copy-notation", cls := "button button-empty", attr("type") := "button")(
                  trans.web.gameCatalogCopyAllLines.txt()
                ),
                button(id := "xiangqi-clear-draft", cls := "button button-empty", attr("type") := "button")(
                  trans.web.gameCatalogClearSavedDraft.txt()
                )
              ),
              p(id := "xiangqi-notation-error", cls := "error", role := "alert", attr("hidden") := true)
            ),
            p(cls := "xiangqi-note")
          ),
          div(
            id := "xiangqi-interface-settings",
            attr("hidden") := true
          )(
            div(cls := "xiangqi-interface-settings__header")(
              h2(id := "xiangqi-interface-settings-title")(trans.web.gameCatalogAnalysisBoard.txt()),
              button(
                id := "xiangqi-interface-settings-close",
                cls := "xiangqi-icon-button",
                attr("type") := "button",
                attr("aria-label") := trans.web.gameCatalogCloseSettings.txt(),
                dataIcon := Icon.X
              )
            ),
            div(cls := "xiangqi-interface-settings__actions")(
              button(id := "xiangqi-flip", attr("type") := "button")(
                strong(dataIcon := Icon.ChasingArrows),
                span(trans.site.flipBoard.txt())
              ),
              button(id := "xiangqi-edit-position", attr("type") := "button")(
                strong(dataIcon := Icon.Pencil),
                span(trans.site.pasteTheFenStringHere())
              ),
              button(id := "xiangqi-continue-here", attr("type") := "button")(
                strong(dataIcon := Icon.Swords),
                span(trans.web.gameCatalogContinueFromHere.txt())
              ),
              button(id := "xiangqi-share-position", attr("type") := "button")(
                strong(dataIcon := Icon.ArrowUpRight),
                span(trans.web.gameCatalogSharePosition.txt())
              )
            ),
            div(cls := "xiangqi-interface-settings__groups")(
              fieldset(
                legend(trans.web.gameCatalogMoveList.txt()),
                notationLayoutSettings,
                settingToggle("xiangqi-setting-inline", trans.web.gameCatalogInlineNotation.txt()),
                settingToggle("xiangqi-setting-annotations", trans.web.gameCatalogMoveEvaluations.txt())
              ),
              fieldset(
                legend(trans.web.gameCatalogBoard.txt()),
                settingToggle("xiangqi-setting-gauge", trans.web.gameCatalogEvaluationGauge.txt()),
                settingToggle("xiangqi-setting-lock-panels", trans.web.gameCatalogLockPanels.txt()),
                settingToggle("xiangqi-setting-best-arrow", trans.web.gameCatalogBestMoveArrow.txt()),
                settingToggle("xiangqi-setting-variation-arrows", trans.web.gameCatalogVariationArrows.txt()),
                settingToggle("xiangqi-setting-coordinates", trans.web.gameCatalogBoardCoordinates.txt())
              )
            )
          )
        )
      )
