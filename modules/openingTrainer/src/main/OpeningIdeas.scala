package lila.openingTrainer

// ECCO 2004 A/B/C/D/E and 陈俊彦's Chinese opening guides (相弈象棋, 2023-12-27).
// Index each verified decision by the actual board, including its reflected counterpart.
private[openingTrainer] object OpeningIdeas:
  val starters = Vector(
    "h3e3" -> "central",
    "c4c5" -> "pawn",
    "g1e3" -> "elephant",
    "h1g3" -> "horseStart",
    "h3d3" -> "palaceCannon",
    "h3f3" -> "advisorCannon"
  )
  val blackStarters: Vector[(Vector[String], String)] = Vector(
    Vector("h3e3", "h10g8", "h1g3", "i10h10", "i1h1", "b10c8") -> "screen",
    Vector("h3e3", "h8e8") -> "sameCannon",
    Vector("h3e3", "b8e8") -> "oppositeCannon",
    Vector("h3e3", "h10g8", "h1g3", "b8d8") -> "palaceHorse",
    Vector("c4c5", "b8c8") -> "pawnCannon",
    Vector("c4c5", "g7g6") -> "counterPawn"
  )
  def startersFor(side: String): Vector[(String, Vector[String], String)] =
    if side == "black" then blackStarters.map((moves, key) => (key, moves, key))
    else starters.map((move, key) => (move, Vector(move), key))
  // ECCO A01–A08 describe these eight first moves explicitly.
  private val examples = starters ++ Vector(
    "f1e2" -> "advisorStart",
    "h1i3" -> "edgeHorse",
    "h3i3" -> "edgeCannon",
    "h3h5" -> "riverPatrol",
    "h3h7" -> "crossRiver",
    "h3g3" -> "soldierBase",
    "h3c3" -> "goldenHook",
    "i4i5" -> "edgeSoldier",
    "h3e3 h10g8" -> "horseGuard",
    "h3e3 b10c8" -> "horseGuard",
    "h3e3 h8e8" -> "sameCannon",
    "h3e3 b8e8" -> "oppositeCannon",
    "h3e3 h10g8 h1g3" -> "developHorse",
    "h3e3 h10g8 h1g3 i10h10 i1h1" -> "directChariot",
    "h3e3 h10g8 h1g3 i10h10 c4c5" -> "pawnFirst",
    "h3e3 h10g8 h1g3 i10h10 g4g5" -> "pawnFirst",
    "h3e3 h10g8 h1g3 i10h10 i1h1 b10c8" -> "screen",
    "h3e3 h10g8 h1g3 i10h10 i1h1 b10c8 c4c5 g7g6 b1c3" -> "seventhHorse",
    "h3e3 h10g8 h1g3 b8d8" -> "palaceHorse",
    "c4c5 b8c8" -> "pawnCannon",
    "c4c5 g7g6" -> "counterPawn",
    "c4c5 b8c8 h3e3" -> "central",
    "g1e3 h8e8" -> "central",
    "g1e3 h8d8" -> "palaceCannon",
    "g1e3 h8f8" -> "advisorCannon",
    "g1e3 b8d8" -> "advisorCannon"
  )
  private def mirror(move: String) =
    move.map(c => if c >= 'a' && c <= 'i' then ('i' - (c - 'a')).toChar else c)
  private lazy val index = examples
    .flatMap: (line, idea) =>
      val original = line.split(' ').toVector
      Vector(original, original.map(mirror)).map: sequence =>
        val fen = sequence.init.foldLeft(Position.root)((fen, move) => Position.play(fen, move).fen)
        (Position.key(fen), sequence.last) -> idea
    .toMap
  def apply(fen: String, move: String): Option[String] = index.get(Position.key(fen) -> move)
