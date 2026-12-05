package lila.openingTrainer

import play.api.libs.json.*
import play.api.libs.ws.{ JsonBodyReadables, JsonBodyWritables, StandaloneWSClient }
import JsonBodyReadables.*
import JsonBodyWritables.*

private[openingTrainer] case class ModelCursor(
    id: String,
    ply: Int,
    hint: Boolean = false,
    missed: Boolean = false
)

private[openingTrainer] case class ModelGame(
    players: String,
    result: String,
    initial: String,
    moves: Vector[String]
):
  lazy val line: Trail = moves.foldLeft(Vector.empty[Ply])((path, move) =>
    path :+ Position.play(path.lastOption.fold(initial)(_.fen), move)
  )
  def at(fen: String): Option[Int] =
    val key = Position.key(fen)
    if Position.key(initial) == key then Some(0)
    else line.indices.find(i => Position.key(line(i).fen) == key).map(_ + 1)

private[openingTrainer] final class ModelGames(
    ws: StandaloneWSClient,
    endpoint: String,
    cache: lila.memo.CacheApi
)(using Executor):
  private val games = cache[String, ModelGame](32, "openingTrainer.modelGames"):
    _.maximumSize(128)
      .expireAfterAccess(30.minutes)
      .buildAsyncFuture: id =>
        ws.url(endpoint.stripSuffix("/") + "/games/game")
          .withRequestTimeout(8.seconds)
          .post(Json.obj("id" -> id, "database" -> "masters"))
          .map: response =>
            require(response.status == 200, "Unknown master game")
            val g = response.body[JsValue]
            val red = (g \ "red" \ "name").as[String]
            val black = (g \ "black" \ "name").as[String]
            val result = (g \ "winner").asOpt[String].fold("½–½")(s => if s == "red" then "1–0" else "0–1")
            ModelGame(
              s"$red – $black",
              result,
              (g \ "initialFen").asOpt[String].filter(_.nonEmpty).getOrElse(Position.root),
              (g \ "moves").as[Vector[String]]
            )
  def get(id: String): Fu[ModelGame] = games.get(id)

  def transition(
      w: Workbook,
      action: String,
      value: String,
      examples: String => Fu[Vector[(String, String)]]
  ): Fu[Workbook] =
    if w.screen == "model" && action == "modelOpen" then
      val fen = Position.at(w.path)
      examples(fen).flatMap: choices =>
        require(choices.exists(_._1 == value), "Choose a game at this position")
        get(value).map: game =>
          val ply =
            game.at(fen).getOrElse(throw IllegalArgumentException("Position unavailable in this game"))
          w.copy(screen = "modelPlay", model = Some(ModelCursor(value, ply)))
    else if w.screen == "modelPlay" then
      val cursor = w.model.get
      if action == "view" then fuccess(w)
      else if action == "model" then fuccess(w.copy(screen = "model", model = None))
      else
        get(cursor.id).map: g =>
          val recorded = g.line.lift(cursor.ply)
          val next = action match
            case "modelPrev" if cursor.ply > 0 => ModelCursor(cursor.id, cursor.ply - 1)
            case "modelNext" if recorded.nonEmpty => ModelCursor(cursor.id, cursor.ply + 1)
            case "modelHint" if recorded.nonEmpty => cursor.copy(hint = true)
            case "move" if recorded.exists(_.move == value) => ModelCursor(cursor.id, cursor.ply + 1)
            case "move" if recorded.nonEmpty =>
              val fen = g.line.take(cursor.ply).lastOption.fold(g.initial)(_.fen)
              require(Position.state(fen).legalMoves.exists(_.value == value), "Illegal move")
              cursor.copy(missed = true)
            case _ => throw IllegalArgumentException("This model game action is unavailable")
          w.copy(model = Some(next))
    else throw IllegalArgumentException("This model game action is unavailable")
