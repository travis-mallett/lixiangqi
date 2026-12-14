package lila.puzzle

import chess.{ Ply, IntRating }
import chess.rating.glicko.Glicko
import lila.db.dsl.{ *, given }

import lila.xiangqi.{ Xiangqi, XiangqiRules }

case class Puzzle(
    id: PuzzleId,
    gameId: GameId,
    gameSource: Option[Puzzle.GameSource],
    sourceSnapshot: Puzzle.SourceSnapshot,
    fen: String,
    line: NonEmptyList[Xiangqi.Uci],
    glicko: Glicko,
    plays: Int,
    vote: Float, // denormalized ratio of voteUp/voteDown
    themes: Set[PuzzleTheme.Key],
    playback: Puzzle.Playback,
    retired: Boolean = false
):
  def gameRef: Puzzle.GameRef =
    gameSource.fold[Puzzle.GameRef](Puzzle.GameRef.Lila(gameId)):
      case Puzzle.GameSource.Catalog(database) =>
        Puzzle.GameRef.Catalog(database = database, id = gameId.value)

  // ply after "initial move" when we start solving
  def initialPly: Ply =
    Ply(XiangqiRules.position(Xiangqi.Position(initialFen = fen)).fold(_ => 0, _.ply))

  lazy val stateAfterInitialMove: Option[Xiangqi.State] =
    XiangqiRules.move(Xiangqi.Position(initialFen = fen), line.head).toOption.map(_.state)

  lazy val initialGame: Xiangqi.Game =
    XiangqiRules
      .game(Xiangqi.Position(initialFen = fen, moves = Vector(line.head)))
      .fold(error => sys.error(s"Can't initialize puzzle $id: $error"), identity)

  lazy val fenAfterInitialMove: String =
    stateAfterInitialMove.map(_.fen).err(s"Can't apply puzzle $id first move")

  lazy val solutionVariation: Xiangqi.VariationResult =
    val moves = playback.solutions.head.map(Xiangqi.Uci.from(_).fold(sys.error, identity))
    XiangqiRules
      .variation(initialGame, moves)
      .fold(error => sys.error(s"Invalid puzzle $id solution: $error"), identity)

  def color =
    stateAfterInitialMove
      .fold(chess.Color.White)(state =>
        if state.turn == Xiangqi.Side.Red then chess.Color.White else chess.Color.Black
      )

  def hasTheme(anyOf: PuzzleTheme*) = anyOf.exists(t => themes(t.key))

  def objective: lila.core.history.PuzzleObjective =
    lila.core.history.PuzzleObjective
      .from(playback.objective)
      .getOrElse(lila.core.history.PuzzleObjective.Tactic)

  def isMate: Boolean = objective == lila.core.history.PuzzleObjective.Mate
  def isTactic: Boolean = objective == lila.core.history.PuzzleObjective.Tactic

object Puzzle:

  case class Playback(objective: String, solutions: Vector[Vector[String]], startingCp: Option[Int]):
    // Published lines begin with the solver's turn and may end in a defender reply.
    def shortestMoves: Option[Int] = Playback.shortestMoves(solutions)

  object Playback:
    def shortestMoves(solutions: Vector[Vector[String]]): Option[Int] =
      solutions.iterator.filter(_.nonEmpty).map(line => (line.length + 1) / 2).minOption

  case class SourcePlayer(color: String, userId: Option[UserId], name: Option[String], rating: Option[Int])
  case class SourceSnapshot(
      initialFen: String,
      moves: Vector[Xiangqi.Uci],
      players: Vector[SourcePlayer],
      name: Option[String] = None,
      event: Option[String] = None,
      sourceUrl: Option[String] = None,
      rated: Option[Boolean] = None,
      perf: Option[String] = None
  )

  enum GameSource:
    case Catalog(database: String)

  enum GameRef:
    case Lila(id: GameId)
    case Catalog(database: String, id: String)

  val idSize = 5

  def toId(id: String) = (id.size == idSize).option(PuzzleId(id))

  /* The mobile app requires numerical IDs.
   * We convert string ids from and to Longs using base 62
   */
  object numericalId:

    private val powers: List[Long] =
      (0 until idSize).toList.map(m => Math.pow(62, m).toLong)

    def apply(id: PuzzleId): Long = id.value.toList
      .zip(powers)
      .foldLeft(0L) { case (l, (char, pow)) =>
        l + charToInt(char) * pow
      }

    def apply(l: Long): Option[PuzzleId] = (l > 130_000).so:
      val str = powers.reverse
        .foldLeft(("", l)) { case ((id, rest), pow) =>
          val frac = rest / pow
          (s"${intToChar(frac.toInt)}$id", rest - frac * pow)
        }
        ._1
      (str.size == idSize).option(PuzzleId(str))

    private def charToInt(c: Char) =
      val i = c.toInt
      if i > 96 then i - 71
      else if i > 64 then i - 65
      else i + 4

    private def intToChar(i: Int): Char = {
      if i < 26 then i + 65
      else if i < 52 then i + 71
      else i - 4
    }.toChar

  case class UserResult(
      puzzleId: PuzzleId,
      userId: UserId,
      win: PuzzleWin,
      rating: (IntRating, IntRating)
  )

  object BSONFields:
    val id = "_id"
    val gameId = "gameId"
    val gameSource = "gameSource"
    val sourceSnapshot = "sourceSnapshot"
    val fen = "fen"
    val line = "line"
    val glicko = "glicko"
    val vote = "vote"
    val voteUp = "vu"
    val voteDown = "vd"
    val plays = "plays"
    val themes = "themes"
    val day = "day"
    val issue = "issue"
    val dirty = "dirty" // themes need to be denormalized
    val tagMe = "tagMe" // pending phase & opening
    val retired = "retired"

  /** Selector shared by all active training consumers; absent is legacy-active. */
  val activeSelector: Bdoc = BSONFields.retired.$ne(true)

  private[puzzle] def eligibleForAngle(themes: List[String], angle: String): Boolean =
    angle == "mix" || themes.contains(angle)

  def activeFor(angle: PuzzleAngle): Bdoc =
    activeSelector ++ angle.asTheme
      .filter(_ != PuzzleTheme.mix.key)
      .fold($empty)(key => $doc("themes" -> key))
