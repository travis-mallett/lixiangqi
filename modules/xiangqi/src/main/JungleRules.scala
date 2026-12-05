package lila.xiangqi

import Xiangqi.*

/** LiXiangQi's open-board Dou Shou Qi edition. The two dens and their traps are owned by a side. */
object JungleRules extends adjudication.RepetitionRules:
  override protected def repetitionReason = "threefold-repetition"
  override protected def quietReason = "jungle-quiet-limit"

  val startFen = "l5t/1d3c1/r1p1w1e/7/7/7/E1W1P1R/1C3D1/T5L w jungle - 0 1"
  val roles =
    Vector(Role.Rat, Role.Cat, Role.Dog, Role.Wolf, Role.Leopard, Role.Tiger, Role.Lion, Role.Elephant)
  private val letters = "rcdwptle"
  private val roleByLetter = letters.zip(roles).toMap
  private val rank = roles.zipWithIndex.toMap
  def letter(role: Role): Char = letters(rank(role))
  def isFen(fen: String): Boolean = fen.split(' ').lift(2).contains("jungle")
  def den(side: Side) = Square(3, side.fold(1, 9))
  private def trap(s: Square, owner: Side) =
    val d = den(owner)
    math.abs(s.file - d.file) + math.abs(s.rank - d.rank) == 1
  private def water(s: Square) =
    s.rank >= 4 && s.rank <= 6 && (s.file == 1 || s.file == 2 || s.file == 4 || s.file == 5)
  private def inside(s: Square) = s.file >= 0 && s.file < 7 && s.rank >= 1 && s.rank <= 9

  def readBoard(fen: String): Option[Board] =
    fen.split(" ", -1).toList match
      case placement :: turn :: "jungle" :: "-" :: quiet :: full :: Nil
          if Set("w", "b")(turn) && quiet.toIntOption.exists(n => n >= 0 && n <= 100) &&
            full.toIntOption.exists(n => n > 0 && n < Int.MaxValue / 2) =>
        val rows = placement.split("/", -1)
        if rows.length != 9 || rows.exists(r =>
            !r.matches("[RCDWPTLErcdwptle1-7]{1,7}") || r.matches(".*[1-7][1-7].*")
          )
        then None
        else
          val expanded = rows.map(_.flatMap(c => if c.isDigit then "." * c.asDigit else c.toString))
          if !expanded.forall(_.length == 7) then None
          else
            val pieces = (for
              (row, i) <- expanded.toVector.zipWithIndex
              (ch, file) <- row.zipWithIndex
              role <- roleByLetter.get(ch.toLower)
            yield Square(file, 9 - i) -> Piece(if ch.isUpper then Side.Red else Side.Black, role)).toMap
            val next = if turn == "w" then Side.Red else Side.Black
            Option.when(
              pieces.nonEmpty && pieces.values.toSet.size == pieces.size &&
                pieces.forall { (s, p) =>
                  (!water(s) || p.role == Role.Rat) && s != den(p.side) &&
                  (s != den(!p.side) || p.side != next)
                } &&
                pieces.values.exists(_.side != next)
            )(Board(pieces, variant = GameVariant.Jungle))
      case _ => None

  private def canTake(from: Square, to: Square, attacker: Piece, victim: Piece) =
    attacker.side != victim.side && water(from) == water(to) &&
      (trap(to, attacker.side) || (!trap(from, !attacker.side) &&
        (if attacker.role == Role.Rat && victim.role == Role.Elephant then true
         else if attacker.role == Role.Elephant && victim.role == Role.Rat then false
         else rank(attacker.role) >= rank(victim.role))))

  private val directions = Vector((0, 1), (0, -1), (1, 0), (-1, 0))
  def destinations(board: Board, from: Square, piece: Piece): Vector[Square] =
    directions.flatMap: (dx, dy) =>
      def next(s: Square) = Square(s.file + dx, s.rank + dy)
      val adjacent = next(from)
      val landing =
        if !water(adjacent) || piece.role == Role.Rat then Some(adjacent)
        else if piece.role == Role.Lion || piece.role == Role.Tiger then
          val first =
            Iterator.iterate(adjacent)(next).dropWhile(s => water(s) && board.pieceAt(s).isEmpty).next()
          Option.unless(water(first))(first)
        else None
      landing.filter(to =>
        inside(to) && to != den(piece.side) && board.pieceAt(to).forall(canTake(from, to, piece, _))
      )

  def winningReason(board: Board, turn: Side): Option[String] =
    if board.pieceAt(den(turn)).exists(_.side != turn) then Some("den-occupied")
    else Option.unless(board.pieces.valuesIterator.exists(_.side == turn))("elimination")
