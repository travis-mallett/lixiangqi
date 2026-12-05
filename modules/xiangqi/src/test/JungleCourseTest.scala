package lila.xiangqi

import java.nio.file.{ Files, Path }
import play.api.libs.json.*

import Xiangqi.*
import adjudication.Ruleset

/** Build the static Learn diagrams with the same referee and history used by live games. */
object JungleCourseReplay:
  private val root = Iterator
    .iterate(Path.of("").toAbsolutePath.normalize)(_.getParent)
    .takeWhile(_ != null)
    .find(p => Files.exists(p.resolve("ui/learn/src/jungle/course.json")))
    .getOrElse(sys.error("Run the course replay inside the LiXiangQi checkout"))
  private val lessons = root.resolve("ui/learn/src/jungle")
  private def read(path: Path) = Json.parse(Files.readString(path))
  private def write(path: Path, value: JsValue): Unit =
    if !Files.isRegularFile(path) || read(path) != value then
      Files.writeString(path, Json.prettyPrint(value) + "\n")

  private def list(value: JsValue, field: String): Vector[String] =
    (value \ field).asOpt[Vector[String]].getOrElse(Vector.empty)
  private def start(fen: String): Game =
    GameVariant.Jungle.initialGame(Some(fen), Ruleset.Jungle).fold(sys.error, identity)
  private def advance(game: Game, move: String): Game =
    val result = XiangqiRules
      .move(game, Uci.unsafe(move))
      .fold(
        msg => sys.error(s"$move at ${game.state.fen} after ${game.moves.mkString(" ")}: $msg"),
        identity
      )
    require(result.notation == move && result.chineseNotation == move, s"Coordinate notation: $move")
    game.applyMove(result).fold(sys.error, identity)
  private def legal(game: Game) = game.state.legalMoves.map(_.value).sorted
  private def snapshot(game: Game) = Json.obj("fen" -> game.state.fen, "legalMoves" -> legal(game))
  private def reject(game: Game, disallowed: Vector[String], id: String): Unit =
    disallowed.foreach: move =>
      require(
        !legal(game).contains(move) && XiangqiRules.move(game, Uci.unsafe(move)).isLeft,
        s"$id teaches an illegal move which is legal: $move at ${game.state.fen}"
      )

  private def course() =
    val foundation = read(lessons.resolve("course.json")).as[Vector[JsObject]]
    val killingMethods = (read(lessons.resolve("killingMethods.json")) \ "stages").as[Vector[JsObject]]
    val tactics = read(lessons.resolve("tactics.json")).as[JsObject]
    val endgame = read(lessons.resolve("endgameBasics.json")).as[Vector[JsObject]]
    val bookOpenings = read(lessons.resolve("bookOpenings.json")).as[Vector[JsObject]]
    val stages = foundation ++ killingMethods ++ Vector(tactics) ++ endgame ++ bookOpenings
    val levels = stages.flatMap(stage => (stage \ "levels").as[Vector[JsObject]])
    val records = levels.map: level =>
      val id = (level \ "id").as[String]
      val history = list(level, "history")
      val initial = start((level \ "fen").as[String])
      val before = history.foldLeft(initial)(advance)
      reject(before, list(level, "illegal"), id)
      val actions = (level \ "actions").as[Vector[JsObject]]
      val (last, frames) =
        actions.foldLeft((before, Vector(snapshot(before)))):
          case ((game, snapshots), action) =>
            reject(game, list(action, "wrongMoves"), id)
            (action \ "kind").as[String] match
              case "move" =>
                val move = (action \ "answer").as[String]
                val next = advance(game, move)
                (next, snapshots :+ snapshot(next))
              case "square" =>
                require(
                  (action \ "answer").as[String].matches("[a-g][1-9]"),
                  s"$id square outside Jungle board"
                )
                (game, snapshots)
              case "choice" =>
                val choices = (action \ "choices").as[Vector[String]]
                require(choices.indices.contains((action \ "answer").as[Int]), s"$id choice outside list")
                (game, snapshots)
              case other => sys.error(s"$id unknown action $other")
      val expected = (level \ "terminal").asOpt[String]
      require(
        last.state.termination == expected,
        s"$id expects $expected but reaches ${last.state.termination} at ${last.state.fen}"
      )
      id -> JsArray(frames)
    require(records.map(_._1).distinct.size == records.size, "Course exercise IDs must be unique")
    JsObject(records)

  def check(): Unit =
    require(
      course() == read(lessons.resolve("positions.json")),
      "Regenerate Jungle course position snapshots"
    )

  def main(args: Array[String]): Unit =
    require(args.sameElements(Array("--write")), "Expected --write")
    write(lessons.resolve("positions.json"), course())

class JungleCourseTest extends munit.FunSuite:
  test("all Jungle Learn legal moves, illegal contrasts and terminal frames agree with the native referee"):
    JungleCourseReplay.check()
