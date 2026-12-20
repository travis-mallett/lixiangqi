package lila.xiangqi

import java.nio.file.{ Files, Path }
import scala.util.Using
import scala.util.control.NonFatal
import play.api.libs.json.*

import Xiangqi.*
import adjudication.Ruleset

/** Replay strategy certificates with the site's referee, independently of the search and its cache.
  * Inputs use Pikafish ranks 0 to 9. After the played moves the defender is on turn.
  */
object MateProofVerifier:
  private val coordinate = "([a-i])([0-9])([a-i])([0-9])".r

  private def move(text: String): Uci = text match
    case coordinate(a, from, b, to) => Uci.unsafe(s"$a${from.toInt + 1}$b${to.toInt + 1}")
    case _ => sys.error(s"Invalid move $text")

  private def play(game: Game, uci: Uci): Game =
    XiangqiRules.move(game, uci).flatMap(game.applyMove).fold(sys.error, identity)

  private def verify(game: Game, attacker: Side, left: Int, lines: Vector[List[Uci]]): Unit =
    val state = game.state
    require(left >= 0, "Exceeded attacker move budget")
    if state.ended then
      require(state.mate && state.gameResult.winner.contains(attacker), "Missing board win")
      require(lines == Vector(Nil), "Duplicate terminal or moves after game end")
    else
      require(lines.nonEmpty && lines.forall(_.nonEmpty), "Missing or truncated continuation")
      val children = lines.groupMap(_.head)(_.tail)
      val attacking = state.turn == attacker
      if attacking then require(children.size == 1, "Expected one attacking move")
      else
        require(
          children.keySet == state.legalMoves.toSet,
          s"Incorrect defense coverage at ${state.fen}"
        )
      children.foreach: (uci, paths) =>
        verify(play(game, uci), attacker, if attacking then left - 1 else left, paths)

  private def replay(puzzle: JsValue): Game =
    val rules = (puzzle \ "ruleset").asOpt[String].getOrElse(Ruleset.Unrestricted.key)
    val input = Position(
      initialFen = (puzzle \ "fen").as[String],
      moves = (puzzle \ "moves").as[Vector[String]].map(move),
      ruleset = Ruleset.fromKey(rules).fold(sys.error, identity)
    )
    XiangqiRules.game(input).fold(sys.error, identity)

  private def checkWin(puzzle: JsValue, result: JsValue): Int =
    val game = replay(puzzle)
    val paths = (result \ "proof").as[Vector[String]].map: line =>
      if line.isEmpty then Nil else line.split(" ", -1).toList.map(move)
    verify(game, !game.state.turn, (puzzle \ "remaining").as[Int], paths)
    (result \ "pv").toOption.foreach: pv =>
      val chosen = pv.as[List[String]].map(move)
      require(paths.contains(chosen) && paths.forall(_.size <= chosen.size), "Invalid longest proof line")
    paths.size

  // The rook can follow either general move. Both lines return to the same checked
  // board and side. Only the unrestricted puzzle rules allow this to repeat forever.
  private def checkCycle(checked: Game): Unit =
    require(checked.ruleset == Ruleset.Unrestricted && checked.state.check)
    require(checked.state.legalMoves.toSet == Set(move("f1f0"), move("f1f2")))
    def key(game: Game) = game.state.fen.split(' ').take(2).toList
    for rank <- List(0, 2) do
      val forced = play(play(checked, move(s"f1f$rank")), move(s"i1i$rank"))
      val back = move(s"f${rank}f1")
      require(forced.state.check && forced.state.legalMoves == Vector(back))
      val repeated = play(play(forced, back), move(s"i${rank}i1"))
      require(key(repeated) == key(checked), "Defense did not close the checking cycle")

  // Each negative fixture has a small, independently checkable witness. A single
  // defense alone does not certify an arbitrary negative result at greater depth.
  private def checkLoss(puzzle: JsValue, result: JsValue): Unit =
    val game = replay(puzzle)
    val pv = (result \ "pv").as[Vector[String]]
    val after = play(game, move(pv.head))
    (puzzle \ "group").as[String] match
      case "countermate" =>
        require(after.state.mate && after.state.gameResult.winner.contains(game.state.turn))
      case "budget" =>
        require((puzzle \ "remaining").as[Int] == 1 && !after.state.ended)
        after.state.legalMoves.foreach: reply =>
          require(play(after, reply).state.legalMoves.nonEmpty, s"Attacker can end the game with $reply")
      case _ if (puzzle \ "id").as[String] == "066FK-quiet" => checkCycle(after)
      case _ => sys.error("No independent refutation check for this position")

  def main(args: Array[String]): Unit =
    require(args.length >= 2, "Usage: MateProofVerifier cases.json results.jsonl ...")
    // Forked SBT tests start in modules/xiangqi. Resolve run arguments from the checkout.
    val root = Iterator
      .iterate(Path.of("").toAbsolutePath.normalize)(_.getParent)
      .takeWhile(_ != null)
      .find(p => Files.isDirectory(p.resolve("tools/mate_solver/verify")))
      .getOrElse(sys.error("Run the verifier inside the LiXiangQi checkout"))
    val puzzles = Json.parse(Files.readString(root.resolve(args.head))).as[Vector[JsValue]]
    val byId = puzzles.map(p => (p \ "id").as[String] -> p).toMap
    require(byId.size == puzzles.size, "Duplicate puzzle id")
    var wins = 0
    var leaves = 0
    var losses = 0
    var failures = 0
    args.tail.foreach: file =>
      Using.resource(scala.io.Source.fromFile(root.resolve(file).toFile, "UTF-8")): source =>
        source.getLines().zipWithIndex.foreach: (text, index) =>
          val result = Json.parse(text)
          val baseline = (result \ "engine").asOpt[String].contains("pikafish")
          val status = (result \ "solverStatus").asOpt[String].getOrElse((result \ "status").as[String])
          if !baseline && status != "unknown" then
            val id = (result \ "id").as[String]
            try
              status match
                case "win" =>
                  leaves += checkWin(byId(id), result)
                  wins += 1
                case "loss" =>
                  checkLoss(byId(id), result)
                  losses += 1
                case _ => sys.error(s"Unexpected solver status $status")
            catch
              case NonFatal(error) =>
                failures += 1
                System.err.println(s"$file:${index + 1} $id: ${error.getMessage}")
    println(s"Verified $wins wins, $leaves terminal paths, $losses refutations, $failures failures")
    require(failures == 0 && wins + losses > 0, "Expected at least one solver decision and no errors")
