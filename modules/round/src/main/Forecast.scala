package lila.round

import chess.Ply
import play.api.libs.json.*

import lila.common.Json.given
import lila.xiangqi.Xiangqi

case class Forecast(_id: GameFullId, steps: Forecast.Steps, date: Instant):

  def version = date.toEpochMilli

  def apply(g: Game, lastMove: Xiangqi.Uci): Option[(Forecast, Xiangqi.Uci)] =
    nextMove(g, lastMove).map { move =>
      copy(
        steps = steps.collect {
          case fst :: snd :: rest
              if rest.nonEmpty && g.ply == fst.ply && fst.matches(g, lastMove) && snd.is(move) =>
            snd :: rest
        },
        date = Forecast.nextDate(version)
      ) -> move
    }

  /** A line may start with the player's own move, which must be played manually first. */
  def remaining(firstPly: Ply, previous: Option[Xiangqi.Uci], previousFen: Option[String] = None): Forecast =
    copy(steps = steps.flatMap:
      case own :: rest
          if own.ply == firstPly - 1 && previous.exists(own.is) && previousFen.forall(_ == own.fen) =>
        Option.when(rest.nonEmpty)(rest)
      case line if line.headOption.exists(_.ply == firstPly) => Some(line)
      case _ => None)

  private def nextMove(g: Game, last: Xiangqi.Uci) =
    steps.collectFirstSome:
      case fst :: snd :: _ if g.ply == fst.ply && fst.matches(g, last) => snd.uciMove
      case _ => none

object Forecast:

  type Steps = List[List[Step]]
  // A full plan carries up to 900 positions, including FEN and localized notation for each.
  val maxBytes = 192 * 1024
  private val maxLines = 30
  private val maxSteps = 30

  def nextDate(version: Long): Instant = java.time.Instant.ofEpochMilli(nowMillis.max(version + 1))

  def valid(steps: Steps, ply: Ply): Boolean =
    steps.size <= maxLines && steps.forall: line =>
      line.nonEmpty && line.size <= maxSteps && line.zipWithIndex.forall: (step, index) =>
        step.ply == ply + (index + 1) && step.uciMove.isDefined && step.fen.nonEmpty

  case class Step(
      ply: Ply,
      uci: String,
      san: String,
      fen: String,
      check: Option[Boolean]
  ):

    def is(move: Xiangqi.Uci) = move.value == uci

    def matches(g: Game, move: Xiangqi.Uci) = is(move) && (!g.xiangqi.isJieqi || fen == g.position.fen)

    def uciMove = Xiangqi.Uci.from(uci).toOption

  given Format[Step] = Json.format
  given stepsReads: Reads[Steps] =
    given Reads[List[Step]] = lila.common.Json.boundedListReads(maxSteps)
    lila.common.Json.boundedListReads(maxLines)

  given Writes[Forecast] = Json.writes

  case object OutOfSync extends lila.core.lilaism.LilaException:
    val message = "Forecast out of sync"
