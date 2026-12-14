package lila.puzzle

import org.apache.pekko.stream.scaladsl.*
import play.api.libs.json.*
import reactivemongo.api.bson.BSONNull
import reactivemongo.pekkostream.cursorProducer

import lila.common.Json.given
import lila.db.dsl.{ *, given }

final class PuzzleActivity(colls: PuzzleColls, cacheApi: lila.memo.CacheApi)(using
    Executor,
    org.apache.pekko.actor.ActorSystem
):

  import PuzzleActivity.*
  import BsonHandlers.given

  // Historical rounds have no rating snapshot. Join those against the puzzle
  // catalogue once per cache period, independently of the new first attempts.
  private val historicalBest = cacheApi[UserId, Option[Int]](256, "puzzle.historicalBest"):
    _.expireAfterWrite(1.hour).buildAsyncFuture: userId =>
      colls.round:
        _.aggregateOne(): framework =>
          import framework.*
          Match($doc("u" -> userId, "w" -> true, "f".$exists(false), "first".$exists(false))) -> List(
            PipelineOperator(
              PuzzleRound.puzzleLookup(colls, List($doc("$project" -> $doc("glicko" -> true))))
            ),
            Unwind("puzzle"),
            Sort(Descending("puzzle.glicko.r")),
            Limit(1)
          )
        .map(_.flatMap(_.child("puzzle")).flatMap(puzzleRating))

  def highestSolved(userId: UserId): Fu[Option[Int]] =
    val recorded = colls.round:
      _.aggregateOne(): framework =>
        import framework.*
        Match($doc("u" -> userId, "first.win" -> true)) -> List(
          Group(BSONNull)("rating" -> MaxField("first.rating"))
        )
      .map(_.flatMap(_.int("rating")))
    recorded.zip(historicalBest.get(userId)).map((recent, historical) => (recent ++ historical).maxOption)

  // Return a single list for all training angles. Avoid shipping the full
  // positions and variations that the public activity export includes.
  def history(userId: UserId, page: Int): Fu[JsObject] =
    val size = 30
    colls.round:
      _.aggregateList(size + 1): framework =>
        import framework.*
        Match($doc("u" -> userId)) -> List(
          Sort(Descending("d"), Descending("_id")),
          Skip((page - 1) * size),
          Limit(size + 1),
          PipelineOperator(
            PuzzleRound.puzzleLookup(
              colls,
              List(
                $doc("$project" -> $doc("glicko" -> true, "playback.solutions" -> true))
              )
            )
          )
        )
      .map: docs =>
        val entries = for
          doc <- docs.take(size)
          round <- doc.asOpt[PuzzleRound]
          puzzle = doc.getAsOpt[List[Bdoc]]("puzzle").flatMap(_.headOption)
          row <- historyEntry(round, puzzle)
        yield row
        Json.obj("entries" -> entries, "hasMore" -> (docs.size > size))

  def stream(config: Config): Source[JsObject, ?] =
    val perSecond = MaxPerSecond(20)

    val baseQuery = $doc(PuzzleRound.BSONFields.user -> config.user.id)
    val timeQueries = List(
      config.before.map(before => $doc(PuzzleRound.BSONFields.date.$lt(before))),
      config.since.map(since => $doc(PuzzleRound.BSONFields.date.$gte(since)))
    ).flatten
    val finalQuery = baseQuery.++(timeQueries*)

    Source.futureSource:
      colls.round
        .map(_.find(finalQuery))
        .map(_.sort($sort.desc(PuzzleRound.BSONFields.date)))
        .map(_.batchSize(perSecond.value))
        .map(_.cursor[PuzzleRound]())
        .map(_.documentSource(config.max.fold(Int.MaxValue)(_.value)))
        .map(_.grouped(perSecond.value))
        .map(_.throttle(1, 1.second))
        .map(_.mapAsync(1)(enrich))
        .map(_.mapConcat(identity))

  private def enrich(rounds: Seq[PuzzleRound]): Fu[Seq[JsObject]] =
    colls.puzzle:
      _.optionsByOrderedIds[Puzzle, PuzzleId](rounds.map(_.id.puzzleId))(_.id).map: puzzles =>
        rounds.zip(puzzles).collect { case (round, Some(puzzle)) =>
          Json.obj(
            "date" -> round.date,
            "win" -> round.win,
            "puzzle" -> JsonView.puzzleJsonStandalone(puzzle)
          )
        }

object PuzzleActivity:

  private def puzzleRating(doc: Bdoc): Option[Int] =
    import lila.rating.Glicko.glickoHandler
    doc.getAsOpt[chess.rating.glicko.Glicko]("glicko").map(_.intRating.value)

  private[puzzle] def historyEntry(round: PuzzleRound, puzzle: Option[Bdoc]): Option[JsObject] =
    val first = round.first
    first
      .map(_.rating)
      .orElse(puzzle.flatMap(puzzleRating))
      .map: rating =>
        val shortest = first
          .flatMap(_.shortest)
          .orElse:
            puzzle
              .flatMap(_.child("playback"))
              .flatMap(_.getAsOpt[Vector[Vector[String]]]("solutions"))
              .flatMap(Puzzle.Playback.shortestMoves)
        Json.obj(
          "id" -> round.id.puzzleId,
          "date" -> round.date.toEpochMilli,
          "rating" -> rating,
          "win" -> first.fold(round.firstWin)(_.win),
          "shortest" -> shortest,
          "moves" -> first.flatMap(_.moves),
          "elapsedMillis" -> first.flatMap(_.elapsedMillis),
          "ratingDiff" -> first.map(_.ratingDiff)
        )

  case class Config(
      user: User,
      max: Option[Max],
      before: Option[Instant],
      since: Option[Instant]
  )
