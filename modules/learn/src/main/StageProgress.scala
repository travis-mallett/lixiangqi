package lila.learn

import lila.common.Form.stringIn

case class StageProgress(scores: Vector[StageProgress.Score]):

  import StageProgress.*

  def withScore(level: Int, s: Score) =
    copy(
      scores = (0 until scores.size.max(level))
        .map: i =>
          scores.lift(i) | Score(0)
        .updated(level - 1, s)
        .toVector
    )

object StageProgress:

  def empty = StageProgress(scores = Vector.empty)

  opaque type Score = Int
  object Score extends OpaqueInt[Score]

  val xiangqiStageNames = Set(
    "advisor",
    "board-layout",
    "cannon",
    "cannon-kills",
    "capture-mechanics",
    "chariot",
    "chariot-kills",
    "checkmate-foundations",
    "elephant",
    "exchanges",
    "flying-general",
    "general",
    "general-kills",
    "horse",
    "horse-kills",
    "material-gain",
    "notation",
    "practice-tactics",
    "soldier",
    "soldier-kills",
    "bishop",
    "capture",
    "castling",
    "check1",
    "check2",
    "checkmate1",
    "combat",
    "enpassant",
    "fork",
    "king",
    "knight",
    "list",
    "outOfCheck",
    "pawn",
    "protection",
    "queen",
    "rook",
    "setup",
    "stalemate",
    "value"
  )

  val jungleStageNames = Set(
    "jungle:board",
    "jungle:movement",
    "jungle:rivers",
    "jungle:traps",
    "jungle:results",
    "jungle:notation",
    "jungle:open-entrance",
    "jungle:remove-guard",
    "jungle:deflect-guard",
    "jungle:tactics",
    "jungle:endgame-races",
    "jungle:endgame-opposition",
    "jungle:endgame-defense",
    "jungle:book-edge-rat",
    "jungle:book-inside-lion"
  )

  val allStageNames = xiangqiStageNames ++ jungleStageNames

  import play.api.data.Forms.*
  val form = play.api.data.Form:
    mapping(
      "stage" -> stringIn(allStageNames),
      "level" -> number(min = 1, max = 20),
      "score" -> number(min = 0, max = 9000)
    )(Tuple3.apply)(lila.common.extensions.unapply)

  val resetForm = play.api.data.Form:
    single("course" -> optional(nonEmptyText))
