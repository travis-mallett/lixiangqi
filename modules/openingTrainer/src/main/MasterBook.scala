package lila.openingTrainer

import play.api.libs.json.*
import play.api.libs.ws.{ JsonBodyReadables, JsonBodyWritables, StandaloneWSClient }
import JsonBodyReadables.*
import JsonBodyWritables.*
import lila.memo.CacheApi

private[openingTrainer] case class Counts(
    moves: Vector[(String, Int)],
    outcomes: Map[String, (Int, Int, Int)] = Map.empty
):
  val total = moves.map(_._2).sum
  def fraction(move: String): Double =
    if total == 0 then 0d else moves.find(_._1 == move).fold(0d)(_._2.toDouble / total)

private[openingTrainer] type Lookup = String => Fu[Counts]

private[openingTrainer] class MasterBook(ws: StandaloneWSClient, endpoint: String, cacheApi: CacheApi)(using
    Executor
):
  private val cached = cacheApi[String, Counts](2048, "openingTrainer.masterMoves"):
    _.maximumSize(8192)
      .expireAfterWrite(4.hours)
      .buildAsyncFuture: key =>
        ws.url(endpoint.stripSuffix("/") + "/opening-book")
          .withRequestTimeout(8.seconds)
          .post(Json.obj("fen" -> key, "results" -> true))
          .flatMap: response =>
            if response.status != 200 then fufail(s"Master Games Database returned HTTP ${response.status}")
            else
              val rows = (response.body[JsValue] \ "results").as[Vector[(String, Int, Int, Int)]]
              val counts = rows.map((move, red, draws, black) => move -> (red + draws + black))
              fuccess(
                Counts(
                  counts.filter(_._2 > 0).sortBy((move, count) => (-count, move)),
                  rows.map((m, r, d, b) => m -> (r, d, b)).toMap
                )
              )
  def apply(fen: String): Fu[Counts] = cached.get(Position.key(fen))

  def examples(fen: String): Fu[Vector[(String, String)]] =
    ws.url(endpoint.stripSuffix("/") + "/explorer")
      .withRequestTimeout(8.seconds)
      .post(Json.obj("fen" -> fen, "database" -> "masters"))
      .map: response =>
        if response.status != 200 then throw IllegalStateException("Master examples unavailable")
        val data = response.body[JsValue]
        val games = (data \ "topGames").as[Vector[JsObject]] ++ (data \ "recentGames").as[Vector[JsObject]]
        games
          .map: g =>
            val red = (g \ "red" \ "name").as[String]
            val black = (g \ "black" \ "name").as[String]
            (g \ "id").as[String] -> s"$red – $black"
          .distinctBy(_._1)

private[openingTrainer] case class Gap(path: Trail, chance: Double)
private[openingTrainer] case class Coverage(answered: Int, gaps: Vector[Gap], unknown: Int):
  val percent = if answered == 0 then 0 else (100d * answered / (answered + gaps.size)).round.toInt

private[openingTrainer] object Coverage:
  // Follow saved answers. Only opponent decisions branch with empirical probabilities.
  // Repeated positions end the current variation; equivalent frontier positions share a gap.
  def inspect(book: Repertoire, start: Trail, lookup: Lookup)(using Executor): Fu[Coverage] =
    val answered = scala.collection.mutable.Set.empty[String]
    val gaps = scala.collection.mutable.Map.empty[String, Gap]
    val expanded = scala.collection.mutable.Map.empty[String, Counts]
    val unknown = scala.collection.mutable.Set.empty[String]
    def visit(path: Trail, chance: Double, ancestors: Set[String]): Funit =
      val fen = Position.at(path)
      val key = Position.key(fen)
      if chance + 1e-10 < 1d / book.goal || ancestors(key) || path.size >= 64 then fuccess(())
      else
        val next = ancestors + key
        val saved = book.from.getOrElse(key, Vector.empty).filterNot(d => book.paused(d.id))
        if Position.side(fen) == book.side then
          if saved.isEmpty then
            if !Position.state(fen).ended then
              val previous = gaps.get(key)
              gaps.update(
                key,
                Gap(
                  previous.filter(_.path.size <= path.size).fold(path)(_.path),
                  previous.fold(chance)(_.chance + chance)
                )
              )
            fuccess(())
          else
            answered += key
            saved.foldLeft(fuccess(()))((work, decision) =>
              work.flatMap(_ => visit(path :+ decision.answer, chance / saved.size, next))
            )
        else
          expanded
            .get(key)
            .fold(lookup(fen))(fuccess)
            .flatMap: counts =>
              expanded.update(key, counts)
              if counts.total == 0 && !Position.state(fen).ended then unknown += key
              counts.moves.foldLeft(fuccess(())): (work, row) =>
                val (move, count) = row
                val relative = count.toDouble / counts.total
                if book.excluded(key + ":" + move) || chance * relative + 1e-10 < 1d / book.goal then work
                else
                  work.flatMap: _ =>
                    val ply = saved
                      .find(_.answer.move == move)
                      .map(_.answer)
                      .getOrElse(Position.play(fen, move))
                      .copy(frequency = relative)
                    visit(path :+ ply, chance * relative, next)
    val base = book.chance(start)
    visit(start, base, Set.empty).map(_ =>
      Coverage(
        answered.size,
        gaps.values.toVector.sortBy(g => (-g.chance, g.path.size, g.path.map(_.move).mkString)),
        unknown.size
      )
    )
