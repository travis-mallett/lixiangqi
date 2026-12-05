package lila.ui

import chess.IntRating
import play.api.libs.json.Json

import lila.core.history.PuzzleHistory
import ScalatagsTemplate.*

final class RatingHistory(helpers: Helpers):
  import helpers.{ *, given }

  def puzzle(history: PuzzleHistory, rating: Option[IntRating] = None)(using Context): Frag =
    st.section(cls := "correspondence-history", attr("data-history-variant") := "puzzle")(
      div(cls := "correspondence-history__header")(
        h2(cls := "history-title")(trans.site.puzzles()),
        rating.map: r =>
          div(cls := "correspondence-history__rating", aria.label := trans.puzzle.ratingX.txt(r.value))(
            span(cls := "correspondence-history__rating-label")(trans.site.rating()),
            strong(cls := "correspondence-history__rating-value")(r.value)
          )
      ),
      chart(history)
    )

  def chart(puzzleHistory: PuzzleHistory)(using Context): Frag =
    def encode(points: List[(String, Int)]) =
      Json.stringify(Json.toJson(points.map((day, score) => Json.arr(day, score, ""))))
    div(cls := "history-chart")(
      st.nav(cls := "history-ranges", aria.label := trans.site.historyDateRange.txt())(
        List(
          "1m" -> trans.site.historyOneMonth,
          "3m" -> trans.site.historyThreeMonths,
          "6m" -> trans.site.historySixMonths,
          "ytd" -> trans.site.historyYearToDate,
          "1y" -> trans.site.historyOneYear,
          "all" -> trans.site.historyAll
        ).map: (key, label) =>
          button(
            tpe := "button",
            attr("data-range") := key,
            attr("aria-pressed") := (key == "all").toString
          )(label())
      ),
      div(cls := "history-legend", role := "group", attr("hidden") := "hidden"),
      div(
        cls := "correspondence-history__plot",
        attr("data-puzzle") := encode(puzzleHistory.overall),
        attr("data-puzzle-mate") := encode(puzzleHistory.mate),
        attr("data-puzzle-tactic") := encode(puzzleHistory.tactic)
      )(
        canvas(role := "img"),
        span(cls := "history-empty")(trans.site.unranked())
      ),
      span(cls := "correspondence-history__value", attr("aria-live") := "polite")
    )
