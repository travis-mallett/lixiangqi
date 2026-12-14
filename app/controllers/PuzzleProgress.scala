package controllers
package puzzleProgress

import play.api.libs.json.Json

import lila.app.{ *, given }
import lila.common.Json.given
import lila.rating.PerfType
import scalalib.model.Days

final class PuzzleProgress(env: Env, apiC: => Api) extends LilaController(env):

  def activity = Scoped(_.Puzzle.Read, _.Web.Mobile) { ctx ?=> me ?=>
    val config = lila.puzzle.PuzzleActivity.Config(
      user = me,
      max = getIntAs[Max]("max").map(_.atLeast(1)),
      before = getTimestamp("before"),
      since = getTimestamp("since")
    )
    apiC.GlobalConcurrencyLimitPerIpAndUserOption(me.some)(env.puzzle.activity.stream(config))(jsToNdJson)
  }

  def apiStats = Scoped(_.Puzzle.Read, _.Web.Mobile) { ctx ?=> me ?=>
    WithMyPerf(PerfType.Puzzle): perf ?=>
      def points(rows: List[(String, Int)]) = rows.map((day, score) => Json.arr(day, score))
      for
        (stats, rawHistory) <- env.puzzle.stats
          .find(me.userId)
          .zip(
            ctx.pref.showRatings.so(env.history.api.puzzleHistory(me.value, perf))
          )
        highest <- ctx.pref.showRatings.so(env.puzzle.activity.highestSolved(me.userId))
        history = Option.when(ctx.pref.showRatings):
          val series = rawHistory.withFallbacks(stats.matePerf, stats.tacticPerf)
          Json.obj(
            "overall" -> points(series.overall),
            "mate" -> points(series.mate),
            "tactic" -> points(series.tactic)
          )
      yield JsonOk(
        stats.toWinRatesJson ++ Json
          .obj(
            "rating" -> Option.when(ctx.pref.showRatings && perf.nb > 0)(perf.intRating),
            "played" -> stats.mix.nb,
            "solved" -> stats.mix.wins,
            "highestSolved" -> highest
          )
          .add("history" -> history)
      ).noCache
  }

  def apiHistory(page: Int) = Scoped(_.Puzzle.Read, _.Web.Mobile) { _ ?=> me ?=>
    Reasonable(page, Max(10000)):
      env.puzzle.activity.history(me.userId, page).map(json => JsonOk(json).noCache)
  }

  def apiDashboard(days: Days) = AuthOrScoped(_.Puzzle.Read, _.Web.Mobile) { _ ?=> me ?=>
    JsonOptionOk:
      env.puzzle.dashboard(me, days).map2 { env.puzzle.jsonView.dashboardJson(_, days) }
  }
