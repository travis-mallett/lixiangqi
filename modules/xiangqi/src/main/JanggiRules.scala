package lila.xiangqi

import scala.util.Try
import lila.xiangqi.Xiangqi.*
import lila.xiangqi.adjudication.Ruleset

object JanggiRules:
  val startFen = "rnba1abnr/4k4/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/4K4/RNBA1ABNR w janggi - 0 1"
  def isFen(fen: String): Boolean = fen.trim.split("\\s+").lift(2).contains("janggi")

  def nativeFen(fen: String): String = fen.trim.replace(" - - ", " janggi - ")

  private def backRank(side: Side, choice: Int): String =
    val left = if (choice & 1) != 0 then "BN" else "NB"
    val right = if (choice & 2) != 0 then "NB" else "BN"
    val rank = "R" + left + "A1A" + right + "R"
    if side.red then rank else rank.reverse.toLowerCase(java.util.Locale.ROOT)

  private lazy val startingFormations = (for
    han <- 0 to 3
    cho <- 0 to 3
  yield startFen
    .replace("rnba1abnr", backRank(Side.Black, han))
    .replace("RNBA1ABNR", backRank(Side.Red, cho))).toSet

  def isStartingFormation(fen: String): Boolean = startingFormations(fen)

  // Han (the second seat) chooses first. Each bit swaps one horse/elephant pair
  // as seen from that player's seat. The finalized FEN is the replay root.
  def formation(game: Game, side: Side, choice: Int): Either[String, Game] =
    if !game.janggiSetup.contains(side) || game.moves.nonEmpty || choice < 0 || choice > 3 then
      Left("Invalid Janggi setup")
    else
      val ranks = game.initialFen.split('/')
      if side.black then ranks(0) = backRank(side, choice)
      else ranks(9) = backRank(side, choice) + " w janggi - 0 1"
      JanggiRules
        .game(Position(ranks.mkString("/")))
        .map(_.copy(janggiSetup = Option.when(side.black)(Side.Red)))

  def botFormation(game: Game, side: Side): Game =
    if game.janggiSetup.contains(side) then
      formation(game, side, java.util.concurrent.ThreadLocalRandom.current().nextInt(4))
        .fold(sys.error, identity)
    else game

  private case class Snapshot(state: State, notation: String, capture: Boolean)

  private def query(fen: String, moves: String, timeline: Boolean, labels: Boolean): Either[String, String] =
    if fen.length > 160 || !isFen(fen) || !Fen.isValid(fen) then Left("Invalid Janggi position")
    else
      Try {
        val fields = fen.trim.split("\\s+")
        require(fields(4).toInt <= 100000 && fields(5).toInt <= 100000, "Invalid Janggi move number")
        fields(2) = "-"
        JanggiReferee.evaluate(fields.mkString(" "), moves, timeline, labels)
      }.toEither.left.map(_.getMessage)

  private def evaluate(fen: String, moves: Vector[Uci], timeline: Boolean): Either[String, Vector[Snapshot]] =
    query(fen, moves.map(_.value).mkString(" "), timeline, false).map { output =>
      output.linesIterator.map { row =>
        val Array(
          position,
          check,
          firstInsufficient,
          secondInsufficient,
          reason,
          score,
          notation,
          capture,
          legal
        ) =
          (row.split("\\t", -1): @unchecked)
        val parts = position.split(' ')
        val side = if parts(1) == "w" then Side.Red else Side.Black
        val result =
          if reason.isEmpty then Result.Ongoing
          else if score.toInt == 0 then Result.Draw
          else if (score.toInt > 0) == side.red then Result.RedWin
          else Result.BlackWin
        val state = State(
          "janggi",
          position.replace(" - - ", " janggi - "),
          (parts(5).toInt - 1) * 2 + side.fold(0, 1),
          side,
          legal.split(' ').iterator.filter(_.nonEmpty).map(Uci.unsafe).toVector.sortBy(_.value),
          check == "1",
          firstInsufficient == "1",
          secondInsufficient == "1",
          firstInsufficient == "1" && secondInsufficient == "1",
          result,
          Ending(reason.nonEmpty, score.toInt.sign),
          Ending(false, 0),
          termination = Option.when(reason.nonEmpty)(reason)
        )
        Snapshot(state, notation, capture == "1")
      }.toVector
    }

  def game(input: Position): Either[String, Game] =
    evaluate(input.initialFen, input.moves, timeline = true).map { rows =>
      Game(rows.head.state.fen, input.moves, rows.tail.map(_.notation), rows.map(_.state), Ruleset.Janggi)
    }

  def move(game: Game, uci: Uci): Either[String, MoveResult] =
    if game.janggiSetup.nonEmpty || game.state.ended || !game.state.legalMoves.contains(uci) then
      Left(s"Illegal Janggi move: ${uci.value}")
    else
      evaluate(game.initialFen, game.moves :+ uci, timeline = false).map { rows =>
        val Snapshot(s, notation, capture) = rows.last
        MoveResult(
          uci,
          notation,
          notation,
          capture,
          s.mate,
          s.variant,
          s.fen,
          s.ply,
          s.turn,
          s.legalMoves,
          s.check,
          s.redInsufficientMaterial,
          s.blackInsufficientMaterial,
          s.insufficientMaterial,
          s.gameResult,
          s.immediateEnd,
          s.optionalEnd,
          termination = s.termination
        )
      }

  def labels(fen: String): Either[String, Map[Uci, String]] =
    query(fen, "", false, true).map { raw =>
      raw.linesIterator.map { line =>
        val Array(move, san) = (line.split('\t'): @unchecked)
        Uci.unsafe(move) -> san
      }.toMap
    }
