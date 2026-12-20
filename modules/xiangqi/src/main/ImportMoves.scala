package lila.xiangqi

import Xiangqi.*

/** The rank convention belongs to the entire record, including all its variations. */
private object ImportMoves:
  private val coordinate = """([a-iA-I])(10|[0-9])([-x]?)([a-iA-I])(10|[0-9])""".r
  private val algebraic = """([KAEHBNRCP]?)([a-i]?)(10|[0-9]?)([x-]?)([a-i])(10|[0-9])""".r
  private val wxf = """([KAEHBNRCPkaehbnrcp])([1-9+-])([+=.-])([1-9])""".r

  def rankOffset(headers: Map[String, String]): Option[Int] =
    headers.get("moveformat").orElse(headers.get("format")).map(_.toLowerCase(java.util.Locale.ROOT)) match
      case Some("iccs" | "ucci" | "pgn-0") => Some(1)
      case Some("pgn-1" | "coordinate") => Some(0)
      // Native replay requests include the LiXiangQi adjudication policy and one-based moves.
      case None if headers.contains("ruleset") => Some(0)
      case _ => None

  private def role(letter: String): Char = letter.toLowerCase(java.util.Locale.ROOT) match
    case "h" => 'n'
    case "e" => 'b'
    case "" => 'p'
    case value => value.head

  private def display(token: String): String = token match
    case wxf(piece, file, action, target) =>
      val name = role(piece) match
        case 'n' => "H"
        case 'b' => "E"
        case _ => piece
      (if file == "+" || file == "-" then file + name else name + file) + action + target
    case _ => token

  final class Reader(private var offset: Option[Int]):
    // Only if the first rank-bearing move fits both conventions do we need a second replay.
    var tryZeroBased = false

    def resolve(game: Game, raw: String): Either[String, Uci] =
      if game.variant != GameVariant.Xiangqi then return XiangqiRules.resolveNotation(game, raw)
      val token = raw.stripSuffix("#").stripSuffix("++").stripSuffix("+")
      val legal = game.state.legalMoves
      val ply = game.state.ply + 1
      def ranked(candidates: Int => Vector[Uci]): Either[String, Uci] =
        val matches = offset match
          case Some(delta) => candidates(delta)
          case None =>
            val native = candidates(0)
            val zero = candidates(1)
            if native.nonEmpty then
              tryZeroBased = zero.nonEmpty
              offset = Some(0)
              native
            else
              offset = Some(1)
              zero
        matches match
          case Vector(move) => Right(move)
          case Vector() => Left(s"Illegal Xiangqi move at ply $ply: $raw")
          case _ => Left(s"Ambiguous Xiangqi move at ply $ply: $raw")

      token match
        // Uppercase piece + rank + lowercase destination (A10e9) is algebraic disambiguation.
        case coordinate(from, rank, separator, to, end)
            if from.head.isLower || to.head.isUpper || separator == "-" =>
          ranked: delta =>
            val key = from.toLowerCase(java.util.Locale.ROOT) + (rank.toInt + delta) +
              to.toLowerCase(java.util.Locale.ROOT) + (end.toInt + delta)
            legal.filter(m =>
              m.value == key &&
                (separator != "x" || Fen.board(game.state.fen).exists(_.pieceAt(m.dest).isDefined))
            )
        case algebraic(piece, file, rank, separator, to, end)
            if piece.nonEmpty || (rank.isEmpty && (file.isEmpty || separator == "x")) =>
          val board = Fen.board(game.state.fen).get
          val expected = role(piece)
          ranked: delta =>
            val dest = to + (end.toInt + delta)
            val capture = board.pieceAt(dest).isDefined
            legal.filter: move =>
              move.dest == dest && capture == (separator == "x") &&
                (file.isEmpty || move.orig.startsWith(file)) &&
                (rank.isEmpty || move.orig.tail == (rank.toInt + delta).toString) &&
                board.pieceAt(move.orig).exists(_.role.forsyth == expected)
        case _ => XiangqiRules.resolveNotation(game, display(token))
