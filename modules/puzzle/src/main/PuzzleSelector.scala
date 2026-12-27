package lila.puzzle

import lila.db.dsl.{ *, given }
import lila.mon.extensions.*

final class PuzzleSelector(
    colls: PuzzleColls,
    pathApi: PuzzlePathApi,
    sessionApi: PuzzleSessionApi,
    anon: PuzzleAnon
)(using Executor):

  import BsonHandlers.given

  import PuzzleSelector.*

  def nextPuzzleFor(
      angle: PuzzleAngle,
      color: Option[Color],
      difficulty: Option[PuzzleDifficulty]
  )(using me: Option[Me], perf: Perf): Fu[Option[Puzzle]] =
    me match
      case Some(me) =>
        given Me = me
        sessionApi
          .continueOrCreateSessionFor(angle, color, difficulty)
          .flatMap(findNextPuzzleFor(_, 0))
          .fold(
            err =>
              logger.warn(s"PuzzleSelector.nextPuzzleFor ${err.getMessage}")
              none[Puzzle]
            ,
            identity
          )
          .mon(lila.mon.puzzle.selector.user.time(angle.categ))
      case None => anon.getOneFor(angle, difficulty | PuzzleDifficulty.Normal, color)

  private def findNextPuzzleFor(
      session: PuzzleSession,
      retries: Int,
      retryLimit: Int = initialRetryLimit
  )(using
      me: Me,
      perf: Perf
  ): Fu[Option[Puzzle]] =
    val angle = session.path.angle
    def retry(next: PuzzleSession, limit: Int = retryLimit): Fu[Option[Puzzle]] =
      sessionApi.set(next)
      findNextPuzzleFor(next, retries + 1, limit)

    nextPuzzleResult(session).flatMap: result =>
      result match
        case NextPuzzleResult.PuzzleMissing(id) => logger.warn(s"Puzzle missing: $id")
        case _ => ()
      result.action(session.path.tier, retries, retryLimit) match
        case Action.Serve(puzzle) =>
          val mon = lila.mon.puzzle.selector.user
          mon.retries(angle.categ).record(retries)
          mon.vote.record(100 + math.round(puzzle.vote * 100))
          mon.tier(session.path.tier.key, angle.categ, session.settings.difficulty.key).increment()
          fuccess(puzzle.some)
        case Action.Skip => retry(session.next)
        case Action.Switch(reason, tier, limit) =>
          pathApi
            .nextFor(s"switchPath.$reason")(angle, tier, session.settings.difficulty, session.previousPaths)
            .flatMap:
              case Some(pathId) => retry(session.switchTo(pathId), limit)
              case None => fuccess(none)
        case Action.Exhausted => fuccess(none)

  private def nextPuzzleResult(session: PuzzleSession)(using me: Me): Fu[NextPuzzleResult] =
    colls
      .path:
        _.aggregateOne(): framework =>
          import framework.*
          Match($id(session.path)) -> List(
            // get the puzzle ID from session position
            Project($doc("puzzleId" -> $doc("$arrayElemAt" -> $arr("$ids", session.positionInPath)))),
            Project:
              $doc(
                "puzzleId" -> true,
                "roundId" -> $doc("$concat" -> $arr(s"${me.userId}${PuzzleRound.idSep}", "$puzzleId"))
              )
            ,
            // fetch the puzzle
            PipelineOperator:
              $doc:
                "$lookup" -> $doc(
                  "from" -> colls.puzzle.name.value,
                  "localField" -> "puzzleId",
                  "foreignField" -> "_id",
                  "as" -> "puzzle",
                  "pipeline" -> List($doc("$match" -> Puzzle.activeFor(session.path.angle)))
                )
            ,
            // look for existing round
            PipelineOperator:
              $doc:
                "$lookup" -> $doc(
                  "from" -> colls.round.name.value,
                  "localField" -> "roundId",
                  "foreignField" -> "_id",
                  "as" -> "round"
                )
          )
      .map: docOpt =>
        import NextPuzzleResult.*
        docOpt.fold[NextPuzzleResult](PathMissing): doc =>
          doc
            .getAsOpt[PuzzleId]("puzzleId")
            .fold[NextPuzzleResult](PathEnded): puzzleId =>
              doc
                .getAsOpt[List[Puzzle]]("puzzle")
                .flatMap(_.headOption)
                .fold[NextPuzzleResult](PuzzleMissing(puzzleId)): puzzle =>
                  candidate(
                    puzzle,
                    session.settings.color,
                    doc.getAsOpt[List[Bdoc]]("round").exists(_.nonEmpty)
                  )
      .monValue: result =>
        lila.mon.puzzle.selector.nextPuzzleResult(result.name)

private[puzzle] object PuzzleSelector:
  private val initialRetryLimit = 10
  private val extraColorChecks = 5
  private val maxRetries = initialRetryLimit + extraColorChecks * (PuzzleTier.values.length - 1)

  enum Action:
    case Serve(puzzle: Puzzle)
    case Skip
    case Switch(reason: String, tier: PuzzleTier, retryLimit: Int)
    case Exhausted

  enum NextPuzzleResult(val name: String):
    case PathMissing extends NextPuzzleResult("pathMissing")
    case PathEnded extends NextPuzzleResult("pathEnded")
    case WrongColor extends NextPuzzleResult("wrongColor")
    case PuzzleMissing(id: PuzzleId) extends NextPuzzleResult("puzzleMissing")
    case PuzzleAlreadyPlayed(puzzle: Puzzle) extends NextPuzzleResult("puzzlePlayed")
    case PuzzleFound(puzzle: Puzzle) extends NextPuzzleResult("puzzleFound")

    def action(tier: PuzzleTier, retries: Int, retryLimit: Int = initialRetryLimit): Action =
      import Action.*
      this match
        case PuzzleFound(puzzle) => Serve(puzzle)
        case PuzzleAlreadyPlayed(puzzle) if retries >= 5 =>
          if retries >= initialRetryLimit then Serve(puzzle)
          else tier.stepDown.fold[Action](Serve(puzzle))(Switch("played", _, retryLimit))
        // Extend the search only on a color-driven descent. Keep counting every actual retry.
        case WrongColor if retries == retryLimit && retries < maxRetries =>
          tier.stepDown.fold[Action](Exhausted)(Switch("wrongColor", _, retryLimit + extraColorChecks))
        case _ if retries >= retryLimit => Exhausted
        case PathMissing => Switch("missing", tier, retryLimit)
        case PathEnded => Switch("ended", tier, retryLimit)
        case _ => Skip

  def candidate(puzzle: Puzzle, color: Option[Color], played: => Boolean): NextPuzzleResult =
    import NextPuzzleResult.*
    if puzzle.retired then PuzzleMissing(puzzle.id)
    else if color.exists(puzzle.color !=) then WrongColor
    else if played then PuzzleAlreadyPlayed(puzzle)
    else PuzzleFound(puzzle)
