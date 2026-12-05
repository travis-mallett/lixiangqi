package lila.core
package history

import alleycats.Zero
import scalalib.model.Days
import _root_.chess.IntRating

import lila.core.perf.{ Perf, PerfKey }
import lila.core.user.{ User, WithPerf }
import lila.core.userId.UserId

enum PuzzleObjective(val key: String, val historyField: String, val perfField: String):
  case Mate extends PuzzleObjective("mate", "puzzleMate", "matePerf")
  case Tactic extends PuzzleObjective("tactic", "puzzleTactic", "tacticPerf")

object PuzzleObjective:
  def from(key: String): Option[PuzzleObjective] = key match
    case "mate" => Some(Mate)
    case "tactic" => Some(Tactic)
    case _ => None

case class PuzzleHistory(
    overall: List[(String, Int)] = Nil,
    mate: List[(String, Int)] = Nil,
    tactic: List[(String, Int)] = Nil
):
  def isEmpty: Boolean = overall.isEmpty && mate.isEmpty && tactic.isEmpty
  def nonEmpty: Boolean = !isEmpty

  def withFallbacks(matePerf: Option[Perf], tacticPerf: Option[Perf]): PuzzleHistory =
    def fallback(points: List[(String, Int)], perfOpt: Option[Perf]): List[(String, Int)] =
      if points.nonEmpty then points
      else
        perfOpt
          .filter(_.nb > 0)
          .flatMap(p => p.latest.map(t => t.toString.take(10) -> p.intRating.value))
          .toList
    copy(
      mate = fallback(mate, matePerf),
      tactic = fallback(tactic, tacticPerf)
    )

object PuzzleHistory:
  val empty: PuzzleHistory = PuzzleHistory()
  given Zero[PuzzleHistory] = Zero(empty)

object HistoryDays:
  def between(from: Instant, to: Instant): Int =
    scalalib.time.daysBetween(from.withTimeAtStartOfDay, to.withTimeAtStartOfDay)

trait HistoryApi:
  def addPuzzle(
      user: User,
      completedAt: Instant,
      perf: Perf,
      objective: Option[(PuzzleObjective, Perf)] = None,
      db: Option[reactivemongo.api.DB] = None
  ): Funit
  def progresses(users: List[WithPerf], perfKey: PerfKey, days: Days): Fu[List[PairOf[IntRating]]]
  def lastWeekTopRating(user: UserId, perf: PerfKey): Fu[IntRating]
  def setPerfRating(user: User, perf: PerfKey, rating: IntRating): Funit
