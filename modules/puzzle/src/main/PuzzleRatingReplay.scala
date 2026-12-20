package lila.puzzle

import java.time.Instant
import scala.collection.mutable
import chess.rating.glicko.Glicko
import play.api.libs.json.Json

/** Chronological input from the writer-gated migration. No database or HTTP server required. */
object PuzzleRatingReplay:
  def main(args: Array[String]): Unit =
    if args.nonEmpty then
      require(args.length == 3 && args(0) == "paths")
      rebuild(args(1), args(2))
      return
    val initial = lila.rating.Perf.defaultPuzzle
    val players = mutable.Map.empty[(String, String), lila.core.perf.Perf].withDefaultValue(initial)
    val puzzles = mutable.Map.empty[String, Glicko]
    val counts = mutable.Map.empty[String, Int].withDefaultValue(0)
    def gl(g: Glicko) = Json.obj("r" -> g.rating, "d" -> g.deviation, "v" -> g.volatility)
    def state(p: lila.core.perf.Perf) =
      Json.obj("gl" -> gl(p.glicko), "nb" -> p.nb, "re" -> p.recent.map(_.value))
    scala.io.Source.stdin
      .getLines()
      .zipWithIndex
      .foreach: (line, index) =>
        val fields = line.split("\\t")
        require(fields.length == 9 && fields(0).toInt == index)
        val uid = fields(1)
        val id = fields(2)
        val objective = fields(3)
        val at = Instant.ofEpochMilli(fields(4).toLong)
        val angle = PuzzleAngle.find(fields(5)).getOrElse(PuzzleAngle.mix)
        val win = PuzzleWin(fields(6) == "1")
        val before = puzzles.getOrElseUpdate(id, Glicko(fields(7).toDouble, 350d, 0.09d))
        val plays = counts(id)
        counts(id) = plays + 1
        val base = Json.obj("index" -> index, "rating" -> before.intRating.value)
        val result =
          if fields(8) == "0" then base ++ Json.obj("diff" -> 0)
          else
            val overall = uid -> "overall"
            val split = uid -> objective
            val a = PuzzleFinisher.advanceDeviation(players(overall), at)
            val b = PuzzleFinisher.advanceDeviation(players(split), at)
            val (next, opp) = PuzzleFinisher.computePair(a, before, plays, win, id)
            val player = PuzzleFinisher.applyPlayerGlicko(a, next, before, angle, win, at, id)
            val sub = PuzzleFinisher.computePlayerPerf(b, before, plays, angle, win, at, id)
            val after = PuzzleFinisher.updatedPuzzle(angle, win, before, opp, a.glicko).getOrElse(before)
            players(overall) = player.copy(recent = Nil)
            players(split) = sub
            puzzles(id) = after
            base ++ Json.obj(
              "diff" -> (player.intRating.value - a.intRating.value),
              "overall" -> state(players(overall)),
              "split" -> state(sub),
              "puzzle" -> gl(after)
            )
        println("REPLAY " + Json.stringify(result))

  private def rebuild(uri: String, database: String): Unit =
    import scala.concurrent.Await
    import lila.core.config.CollName
    import lila.db.AsyncColl
    import reactivemongo.api.{ AsyncDriver, MongoConnection }
    given Executor = scala.concurrent.ExecutionContext.global
    val driver = new AsyncDriver()
    try
      val task = for
        connection <- MongoConnection.fromString(uri).flatMap(driver.connect(_))
        db <- connection.database(database)
        _ <-
          def coll(name: String) =
            new AsyncColl(CollName(name), () => fuccess(db.collection[lila.db.dsl.Coll](name)))
          val journal = coll("puzzle2_publication")
          val colls = PuzzleColls(
            coll("puzzle2_puzzle"),
            coll("puzzle2_round"),
            coll("puzzle2_path"),
            journal,
            coll("puzzle2_user_stats")
          )
          new PuzzlePublication(colls, journal).refreshOffline("selection-seed2470-v1")
      yield ()
      Await.result(task, 30.minutes)
    finally Await.result(driver.close(), 60.seconds)
