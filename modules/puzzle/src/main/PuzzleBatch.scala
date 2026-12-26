package lila.puzzle

import lila.db.dsl.*
import lila.mon.extensions.*

// mobile app
final class PuzzleBatch(
    colls: PuzzleColls,
    anonApi: PuzzleAnon,
    pathApi: PuzzlePathApi,
    selector: PuzzleSelector
)(using Executor):

  import BsonHandlers.given

  // World one teaches only single-move double-cannon finishes. Filter before
  // sampling so an exhausted pool never falls back to unrelated puzzles.
  def lotus(nb: Int, color: Option[Color]): Fu[Vector[Puzzle]] =
    if nb < 1 then fuccess(Vector.empty)
    else
      val size = PuzzleBatch.sampleSize(nb, color)
      colls.puzzle:
        _.aggregateList(size): framework =>
          import framework.*
          Match(PuzzleBatch.lotusSelector) -> List(Sample(size))
        .map(docs => PuzzleBatch.select(docs.iterator.flatMap(puzzleReader.readOpt), nb, color))

  def nextForMe(difficulty: PuzzleDifficulty, nb: Int)(using Option[Me], Perf): Fu[Vector[Puzzle]] =
    nextForMe(PuzzleAngle.mix, PuzzleSettings(difficulty, none), nb)

  def nextForMe(
      angle: PuzzleAngle,
      settings: PuzzleSettings,
      nb: Int
  )(using me: Option[Me], perf: Perf): Fu[Vector[Puzzle]] =
    import settings.*
    if nb < 1 then fuccess(Vector.empty)
    else if nb == 1 then selector.nextPuzzleFor(angle, color.map(some), difficulty.some).map(_.toVector)
    else
      me.foldUse(anonApi.getBatchFor(angle, difficulty, nb, color)): me ?=>
        val tier =
          if perf.nb > 5000 then PuzzleTier.good
          else if PuzzleDifficulty.isExtreme(difficulty) then PuzzleTier.good
          else PuzzleTier.top
        pathApi
          .nextFor("batch")(angle, tier, difficulty, Set.empty)
          .flatMapz: pathId =>
            val size = PuzzleBatch.sampleSize(nb, color)
            colls
              .path:
                _.aggregateList(size): framework =>
                  import framework.*
                  Match($id(pathId)) -> List(
                    Project($doc("puzzleId" -> "$ids", "_id" -> false)),
                    Unwind("puzzleId"),
                    Sample(size),
                    PipelineOperator:
                      $lookup.simple(
                        from = colls.puzzle.name,
                        local = "puzzleId",
                        foreign = "_id",
                        as = "puzzle",
                        pipe = List($doc("$match" -> Puzzle.activeFor(angle)))
                      )
                    ,
                    Unwind("puzzle"),
                    PipelineOperator:
                      $doc("$replaceWith" -> "$puzzle")
                  )
                .map(docs => PuzzleBatch.select(docs.iterator.flatMap(puzzleReader.readOpt), nb, color))
              .mon(lila.mon.puzzle.selector.user.batch(nb = nb))

object PuzzleBatch:
  // The solver side is only known after reading the puzzle and applying its first move.
  private[puzzle] def sampleSize(nb: Int, color: Option[Color]): Int =
    if color.isDefined then 3 * nb else nb

  private[puzzle] def select(candidates: Iterator[Puzzle], nb: Int, color: Option[Color]): Vector[Puzzle] =
    candidates.filter(p => color.forall(_ == p.color)).take(nb).toVector

  private[puzzle] val lotusSelector = Puzzle.activeSelector ++ $doc(
    "themes" -> "doubleCannons",
    "playback.objective" -> "mate",
    "playback.solutions.0" -> $doc("$size" -> 1),
    "playback.solutions" -> $doc("$not" -> $doc("$elemMatch" -> $doc("$not" -> $doc("$size" -> 1))))
  )
