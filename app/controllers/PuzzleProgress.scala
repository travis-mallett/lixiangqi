package controllers
package puzzleProgress

import play.api.libs.json.Json

import lila.app.{ *, given }
import lila.common.Json.given
import lila.rating.PerfType
import lila.puzzle.PuzzleCourse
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

  private val fetchRateLimit =
    env.security.ipTrust.rateLimit(300, 1.hour, "puzzle.map.fetch.ip", _.antiScraping(dch = 5, others = 1))
  private val solveRateLimit =
    env.security.ipTrust.rateLimit(400, 1.hour, "puzzle.map.solve.ip", _.proxyMultiplier(2))

  private def progressJson(me: Me) =
    for
      status <- env.puzzle.kidsRewards.progress(me.userId)
      wallet <-
        if me.kid.yes then env.puzzle.kidsAvatar.balance(me.userId).map(r => Json.obj("rewards" -> r))
        else fuccess(Json.obj())
    yield status.json ++ wallet ++ Json.obj("picture" -> me.value.pictureUrl, "user" -> me.userId.value)

  private val settingNames = Set("rated", "continuous", "background")

  private def courseOptions(using me: Me) =
    env.pref.api
      .get(me.value)
      .map: pref =>
        val values = settingNames.flatMap: name =>
          pref.tags.get("puzzleMap_" + name).flatMap(_.toBooleanOption).map(name -> _)
        Json.toJson(values.toMap)

  def courseSettings =
    AuthOrScopedBodyWithParser(parse.json(maxLength = 512))(_.Puzzle.Write, _.Web.Mobile) { ctx ?=> me ?=>
      val body = ctx.body.body
      val update = for
        user <- (body \ "user").asOpt[String] if user == me.userId.value
        name <- (body \ "name").asOpt[String] if settingNames(name)
        value <- (body \ "value").asOpt[Boolean]
      yield (name, value)
      update match
        case None => fuccess(BadRequest(jsonError("Invalid map preference")))
        case Some((name, value)) =>
          env.pref.api
            .setPref(
              me.value,
              (p: lila.pref.Pref) => p.copy(tags = p.tags.updated("puzzleMap_" + name, value.toString))
            )
            .flatMap(_ => courseOptions.map(settings => Ok(settings).noCache))
    }

  def courseProgress = OpenOrScoped(_.Puzzle.Read, _.Web.Mobile): ctx ?=>
    ctx.me
      .fold(fuccess(PuzzleCourse.Progress(0, false, false).json)): user =>
        progressJson(user)
          .zip(courseOptions(using user))
          .map: (status, settings) =>
            status ++ Json.obj("settings" -> settings)
      .map(data => Ok(data).withHeaders("Cache-Control" -> "private, no-store"))

  def courseLesson(no: Int) = OpenOrScoped(_.Puzzle.Read, _.Web.Mobile): ctx ?=>
    fetchRateLimit(rateLimited):
      PuzzleCourse.lesson(no).map(_.fold(NotFound(jsonError("Unknown lesson")))(item => Ok(item.json)))

  def coursePlay(no: Int) =
    AuthOrScopedBodyWithParser(parse.json(maxLength = 4096))(_.Puzzle.Write, _.Web.Mobile) { ctx ?=> me ?=>
      if (ctx.body.body \ "user").asOpt[String].exists(_ != me.userId.value) then
        fuccess(Conflict(jsonError("Account changed")))
      else
        solveRateLimit(rateLimited):
          PuzzleCourse
            .lesson(no)
            .flatMap: lesson =>
              lesson.flatMap(_.check(ctx.body.body)) match
                case None => fuccess(BadRequest(jsonError("Invalid course attempt")))
                case Some(play) =>
                  WithMyPerf(PerfType.Puzzle):
                    env.puzzle.finisher
                      .course(play)
                      .flatMap: saved =>
                        if saved then env.puzzle.dashboard.invalidate(me.userId)
                        progressJson(me).map: data =>
                          val n = (data \ "completed").as[Int]
                          if n < no - 1 || (play.solved && n < no) then Conflict(data)
                          else Ok(data)
    }
