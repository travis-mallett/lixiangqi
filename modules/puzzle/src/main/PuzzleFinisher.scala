package lila.puzzle

import chess.{ Rated, ByColor }
import chess.rating.IntRatingDiff
import chess.rating.glicko.{ Glicko, GlickoCalculator }
import scalalib.actor.AsyncActorSequencers

import lila.common.Bus
import lila.core.perf.Perf
import lila.db.dsl.{ *, given }
import lila.puzzle.PuzzleForm.batch.Solution
import lila.rating.PerfExt.*
import lila.rating.PerfType

final private[puzzle] class PuzzleFinisher(
    api: PuzzleApi,
    userApi: lila.core.user.UserApi,
    historyApi: lila.core.history.HistoryApi,
    statsApi: PuzzleStatsApi,
    colls: PuzzleColls,
    mobileAttempts: PuzzleMobileAttempts,
    kidsRewards: KidsRewards
)(using Executor, lila.core.config.RateLimit)(using scheduler: Scheduler):

  private val sequencer = AsyncActorSequencers[PuzzleId](
    maxSize = Max(64),
    expiration = 5.minutes,
    timeout = 5.seconds,
    name = "puzzle.finish",
    lila.mon.asyncActorMonitor.full
  )

  def batch(
      angle: PuzzleAngle,
      solutions: List[Solution],
      client: PuzzleSubmission.Client
  )(using me: Me, perf: Perf): Fu[PuzzleFinisher.Batch] =
    val single = solutions.sizeIs == 1
    PuzzleFinisher.scoreBatch(solutions, perf): (sol, current) =>
      finish(angle, sol, client, single)(using me, current)

  def apply(
      id: PuzzleId,
      angle: PuzzleAngle,
      data: PuzzleForm.RoundData,
      traffic: lila.core.traffic.TrafficEvent
  )(using me: Me, perf: Perf): Fu[Option[PuzzleFinisher.Completed]] =
    val sol = Solution(
      id,
      data.win,
      data.rated,
      attempt = data.trafficAttempt.map(token => s"web:$token"),
      moves = data.moves,
      elapsedMillis = data.elapsedMillis,
      line = data.line,
      continuation = data.continuation
    )
    finish(angle, sol, PuzzleSubmission.Client.Web, single = true, traffic = Some(traffic))

  def course(play: PuzzleCourse.Play)(using me: Me, perf: Perf): Fu[Boolean] =
    val sol = Solution(
      play.item.id,
      PuzzleWin(play.solved),
      Rated(play.rated),
      moves = Some(play.moves),
      elapsedMillis = play.elapsed
    )
    finish(play.item.angle, sol, PuzzleSubmission.Client.Other, single = true, coursePlay = Some(play))
      .map(_.isDefined)

  private def finish(
      angle: PuzzleAngle,
      submitted: Solution,
      client: PuzzleSubmission.Client,
      single: Boolean,
      traffic: Option[lila.core.traffic.TrafficEvent] = None,
      coursePlay: Option[PuzzleCourse.Play] = None
  )(using me: Me, perf: Perf): Fu[Option[PuzzleFinisher.Completed]] =
    import PuzzleFinisher.Completed
    val id = submitted.id
    val attempt = submitted.attempt
    def judge(puzzle: Puzzle) =
      // Course answers were already checked against the selected lesson and its revision.
      if coursePlay.isDefined then PuzzleSubmission.Decision(submitted.win, submitted.rated)
      else PuzzleSubmission.judge(puzzle, submitted, client, single)

    lazy val ratingUpdateAllowed = canUpdatePuzzleRating(me.userId, false)(true)
    def score(
        tx: reactivemongo.api.DB,
        perf: Perf,
        assisted: Boolean = false
    ): Fu[Option[Completed]] =
      val db = Some(tx)
      if coursePlay.isEmpty && api.casual(me.value, id) then
        api.puzzle
          .find(id, db)
          .map(
            _.map(puzzle =>
              Completed(
                PuzzleRound(PuzzleRound.Id(me.userId, id), judge(puzzle).win, None, nowInstant),
                perf,
                IntRatingDiff(0),
                true
              )
            )
          )
      else
        api.round
          .find(me.value, id, db)
          .flatMap(prev => api.puzzle.find(id, db).map(puzzle => (prev, puzzle)))
          .flatMap:
            case (_, None) => fuccess(none)
            case (prevRound, Some(puzzle)) =>
              val now = nowInstant
              val decision = judge(puzzle)
              val win = decision.win
              val rated = decision.rated
              val bp = coursePlay.map(p =>
                if assisted || rated.no || prevRound.isDefined || api.casual(me.value, id) then 0
                else p.item.weight(puzzle.glicko.provisional.yes, win.yes)
              )
              prevRound
                .match
                  case Some(prev) =>
                    fuccess:
                      (prev.updateWithWin(win), none, perf, none)
                  case None if rated.no || bp.contains(0) =>
                    fuccess:
                      val round = PuzzleRound(
                        id = PuzzleRound.Id(me.userId, puzzle.id),
                        win = win,
                        fixedAt = none,
                        date = now
                      )
                      (round, none, perf, none)
                  case None =>
                    userApi
                      .dubiousPuzzle(me.userId, perf)
                      .zip(
                        statsApi
                          .ratingForSolve(me.userId, puzzle.objective, coursePlay.isEmpty.option(now), tx)
                      )
                      .map: (dubiousPlayer, scoring) =>
                        // For rating computation the player is white and the puzzle is black.
                        val (userGlicko, puzzleGlicko) =
                          PuzzleFinisher.computePair(perf, puzzle.glicko, puzzle.plays, win, puzzle.id.value)
                        val updatePuzzleGlicko =
                          coursePlay.isEmpty && !dubiousPlayer && ratingUpdateAllowed
                        val newPuzzleGlicko = updatePuzzleGlicko.so:
                          PuzzleFinisher
                            .updatedPuzzle(angle, win, puzzle.glicko, puzzleGlicko, perf.glicko)
                            .filter(_ != puzzle.glicko)
                        val round =
                          PuzzleRound(
                            id = PuzzleRound.Id(me.userId, puzzle.id),
                            win = win,
                            fixedAt = none,
                            date = now
                          )
                        val userPerf =
                          PuzzleFinisher.applyPlayerGlicko(
                            perf,
                            userGlicko,
                            puzzle.glicko,
                            angle,
                            win,
                            now,
                            puzzle.id.value,
                            bp
                          )
                        val newObjPerf =
                          PuzzleFinisher.computePlayerPerf(
                            scoring.perf,
                            puzzle.glicko,
                            puzzle.plays,
                            angle,
                            win,
                            now,
                            puzzle.id.value,
                            bp
                          )
                        (round, newPuzzleGlicko, userPerf, Some(scoring.copy(perf = newObjPerf)))
                .flatMap:
                  case (round, newPuzzleGlicko, userPerf, updatedObj) =>
                    import lila.rating.Glicko.glickoHandler
                    val diff = userPerf.intRating.value - perf.intRating.value
                    val recorded = if prevRound.isDefined then round
                    else
                      round.copy(
                        first = Some(
                          PuzzleRound.FirstAttempt(
                            win.yes,
                            puzzle.glicko.intRating.value,
                            diff,
                            puzzle.playback.shortestMoves,
                            submitted.line.map(line => (line.size + 1) / 2).orElse(submitted.moves),
                            submitted.elapsedMillis
                          )
                        )
                      )
                    for
                      _ <- api.round.upsert(recorded, angle, db)
                      _ <- prevRound.isEmpty.so(
                        statsApi.recordSolve(me.userId, puzzle.themes, win, updatedObj, tx)
                      )
                      _ <- (userPerf != perf).so(
                        userApi.setPerf(me.userId, PerfType.Puzzle, userPerf.clearRecent, db)
                      )
                      _ <- (userPerf != perf).so(
                        historyApi
                          .addPuzzle(me.value, now, userPerf, updatedObj.map(s => s.objective -> s.perf), db)
                      )
                      _ <- PuzzleMobileAttempts.readWrite(colls.puzzle, db)(
                        _.update.one(
                          $id(puzzle.id),
                          $inc(Puzzle.BSONFields.plays -> $int(1)) ++ newPuzzleGlicko
                            .so(glicko => $set(Puzzle.BSONFields.glicko -> glicko))
                        )
                      )
                    yield Some(
                      Completed(
                        recorded,
                        userPerf,
                        IntRatingDiff(diff),
                        true,
                        prevRound.isEmpty.option(perf),
                        bp
                      )
                    )

    def signedScore(db: reactivemongo.api.DB): Fu[Option[Completed]] =
      for
        current <- userApi.perfInTransaction(me.userId, PerfType.Puzzle, db)
        completed <- score(db, current)
        _ <- completed.so(done => kidsRewards.mobile(db, client, submitted, done))
      yield completed

    def playCourse(play: PuzzleCourse.Play) = mobileAttempts.signedTransaction: db =>
      kidsRewards
        .progress(me.userId, Some(db))
        .flatMap: status =>
          if play.item.no != status.completed + 1 then fuccess(Option.empty[Completed])
          else if play.hint then kidsRewards.course(db, me.userId, play, 0).inject(Option.empty[Completed])
          else
            for
              current <- userApi.perfInTransaction(me.userId, PerfType.Puzzle, db)
              completed <- score(db, current, status.hinted || status.missed)
              _ <- completed.so: done =>
                val qualified =
                  play.solved && play.rated && !status.hinted && !status.missed && done.firstPerf.isDefined
                kidsRewards
                  .record(db, done.round, qualified)
                  .flatMap(_ => kidsRewards.course(db, me.userId, play, done.courseBP.getOrElse(0)))
            yield completed

    val result = sequencer(id):
      if coursePlay.isDefined then playCourse(coursePlay.get)
      else
        attempt match
          case None => mobileAttempts.signedTransaction(signedScore)
          case Some(token) =>
            mobileAttempts
              .deliver(Some(me.userId), id, token): db =>
                signedScore(db).map(_.map(done => (done.round.win, done.diff.value, done)))
              .map(_.map { (ack, fresh) =>
                fresh.getOrElse(
                  Completed(
                    PuzzleRound(PuzzleRound.Id(me.userId, id), ack.win, None, nowInstant),
                    perf,
                    IntRatingDiff(ack.diff),
                    false
                  )
                )
              })

    result.addEffect: completed =>
      completed
        .filter(_.fresh)
        .foreach: done =>
          val win = done.round.win
          val outcome = if win.yes then "won" else "failed"
          done.firstPerf.foreach(previous =>
            Bus.pub(Puzzle.UserResult(id, me.userId, win, previous.intRating -> done.perf.intRating))
          )
          val eventAttempt = attempt
            .fold(java.util.UUID.randomUUID())(token =>
              java.util.UUID.nameUUIDFromBytes(
                s"puzzle/${me.userId}/$id/$token".getBytes(java.nio.charset.StandardCharsets.UTF_8)
              )
            )
            .toString
          Bus.pub(
            traffic
              .map(event => event.copy(dimensions = event.dimensions.updated("outcome", outcome)))
              .getOrElse(
                lila.core.traffic.TrafficEvent(
                  s"puzzle/$eventAttempt",
                  "puzzle.completed",
                  nowInstant,
                  Some(me.userId),
                  Some(eventAttempt),
                  Map(
                    "theme" -> angle.key,
                    "mode" -> (if submitted.rated.yes then "rated" else "casual"),
                    "outcome" -> outcome
                  )
                )
              )
              .copy(at = nowInstant)
          )

  private val canUpdatePuzzleRating =
    lila.memo.RateLimit[UserId](300, 1.day, key = "puzzle.canUpdatePuzzleRating")

  def incPuzzlePlays(puzzleId: PuzzleId): Funit =
    colls.puzzle.map(_.incFieldUnchecked($id(puzzleId), Puzzle.BSONFields.plays))

object PuzzleFinisher:
  final case class Completed(
      round: PuzzleRound,
      perf: Perf,
      diff: IntRatingDiff,
      fresh: Boolean,
      firstPerf: Option[Perf] = None,
      courseBP: Option[Int] = None
  )

  final case class Batch(completed: List[Completed], deferred: List[PuzzleId]):
    def rejected(requested: List[PuzzleId]): List[(PuzzleId, String)] =
      val acknowledged = completed.iterator.map(_.round.id.puzzleId).toSet
      val retry = deferred.toSet
      requested.distinct
        .filterNot(acknowledged)
        .map(id => id -> (if retry(id) then "rateLimited" else "missing"))

  // The native clients send one item. For a longer batch, preserve committed
  // acknowledgements if a later item runs out of account credits.
  private[puzzle] def scoreBatch(solutions: List[Solution], initial: Perf)(
      run: (Solution, Perf) => Fu[Option[Completed]]
  )(using Executor): Fu[Batch] =
    def loop(todo: List[Solution], perf: Perf, done: List[Completed]): Fu[Batch] =
      todo match
        case Nil => fuccess(Batch(done.reverse, Nil))
        case sol :: rest =>
          run(sol, perf)
            .flatMap:
              case Some(completed) => loop(rest, completed.perf, completed :: done)
              case None => loop(rest, perf, done)
            .recover:
              case PuzzleSubmission.TooSoon if done.nonEmpty => Batch(done.reverse, todo.map(_.id))
    loop(solutions, initial, Nil)

  // Puzzle ratings can legitimately fall below the game rating floor of 400.
  extension (g: Glicko)
    private[puzzle] def puzzleCap: Glicko =
      lila.rating.GlickoExt.cap(g).copy(rating = g.rating.max(0d))
    private def validPuzzleRating: Boolean =
      g.rating >= 0 && lila.rating.GlickoExt.sanityCheck(g.copy(rating = g.rating.max(1d)))

  private def bounded(old: Glicko, next: Glicko): Glicko =
    val limit = lila.rating.Glicko.maxRatingDelta
    next.copy(rating = next.rating.max(old.rating - limit).min(old.rating + limit)).puzzleCap

  private[puzzle] def updatedPuzzle(
      angle: PuzzleAngle,
      win: PuzzleWin,
      before: Glicko,
      next: Glicko,
      player: Glicko
  ): Option[Glicko] =
    Some(ponder.puzzle(angle, win, before -> bounded(before, next), player)).filter(_.validPuzzleRating)

  private val calculator = GlickoCalculator()

  private[puzzle] def computePair(
      perf: Perf,
      puzzleGlicko: Glicko,
      puzzlePlays: Int,
      win: PuzzleWin,
      puzzleIdForLog: String
  ): (Glicko, Glicko) =
    val players = ByColor(
      chess.rating.glicko.Player(perf.glicko.puzzleCap, perf.nb, perf.latest),
      chess.rating.glicko.Player(puzzleGlicko.puzzleCap, puzzlePlays, none)
    )
    calculator
      .computeGame:
        chess.rating.glicko.Game(players, chess.Outcome(Color.fromWhite(win.yes).some))
      .map(_.map(_.glicko))
      .fold(
        err =>
          logger.error(s"Failed to compute glicko for puzzle $puzzleIdForLog", err)
          players.map(_.glicko).toPair
        ,
        _.toPair
      )

  private[puzzle] def applyPlayerGlicko(
      perf: Perf,
      userGlicko: Glicko,
      puzzleGlicko: Glicko,
      angle: PuzzleAngle,
      win: PuzzleWin,
      now: Instant,
      puzzleIdForLog: String,
      courseBP: Option[Int] = None
  ): Perf =
    val old = perf.glicko
    val raw = bounded(old, userGlicko)
    val candidate =
      if raw.validPuzzleRating then raw
      else
        logger.error(s"Invalid player Glicko for puzzle $puzzleIdForLog")
        old
    val weighted = courseBP.fold(ponder.player(angle, win, old -> candidate, puzzleGlicko))(bp =>
      old.average(candidate, bp.toFloat / 10000f)
    )
    val rating = if win.yes then weighted.rating.max(old.rating) else weighted.rating.min(old.rating)
    val recent = if perf.nb < 10 then perf.recent
    else (candidate.intRating :: perf.recent).take(lila.rating.Perf.recentMaxSize)
    perf.copy(
      glicko = weighted.copy(rating = rating.max(0d)),
      nb = perf.nb + 1,
      recent = recent,
      latest = Some(now)
    )

  def computePlayerPerf(
      perf: Perf,
      puzzleGlicko: Glicko,
      puzzlePlays: Int,
      angle: PuzzleAngle,
      win: PuzzleWin,
      now: Instant,
      puzzleIdForLog: String,
      courseBP: Option[Int] = None
  ): Perf =
    val (userGlicko, _) = computePair(perf, puzzleGlicko, puzzlePlays, win, puzzleIdForLog)
    applyPlayerGlicko(perf, userGlicko, puzzleGlicko, angle, win, now, puzzleIdForLog, courseBP)

  /** Advances a stored perf's deviation from perf.latest to `at` for chronological historical replay. */
  def advanceDeviation(perf: Perf, at: Instant): Perf =
    perf.latest match
      case Some(last) if last.isBefore(at) =>
        val d = lila.rating.Glicko.calculator
          .previewDeviation(
            chess.rating.glicko.Player(perf.glicko.puzzleCap, perf.nb, perf.latest),
            at,
            reverse = false
          )
          .atLeast(lila.rating.Glicko.minDeviation)
          .atMost(lila.rating.Glicko.maxDeviation)
        perf.copy(glicko = perf.glicko.copy(deviation = d))
      case _ => perf

  private[puzzle] object ponder:

    // themes that don't hint at the solution
    private val nonHintingThemes: Set[PuzzleTheme.Key] = Set(
      PuzzleTheme.endgame,
      PuzzleTheme.rookEndgame,
      PuzzleTheme.bishopEndgame,
      PuzzleTheme.pawnEndgame,
      PuzzleTheme.knightEndgame,
      PuzzleTheme.queenEndgame,
      PuzzleTheme.queenRookEndgame,
      PuzzleTheme.master,
      PuzzleTheme.masterVsMaster,
      PuzzleTheme.superGM
    ).map(_.key)

    private def isHinting(theme: PuzzleTheme.Key) = !nonHintingThemes(theme)

    // themes that make the solution very obvious
    private val isObvious: Set[PuzzleTheme.Key] = Set(
      PuzzleTheme.enPassant,
      PuzzleTheme.attackingF2F7,
      PuzzleTheme.doubleCheck,
      PuzzleTheme.mateIn1,
      PuzzleTheme.castling
    ).map(_.key) ++ PuzzleTheme.allMates

    private def weightOf(angle: PuzzleAngle, win: PuzzleWin) =
      angle.asTheme.fold(1f): theme =>
        if theme == PuzzleTheme.mix.key then 1
        else if isObvious(theme) then if win.yes then 0.1f else 0.4f
        else if isHinting(theme) then if win.yes then 0.2f else 0.7f
        else if win.yes then 0.7f
        else 0.8f

    def player(angle: PuzzleAngle, win: PuzzleWin, glicko: (Glicko, Glicko), puzzle: Glicko) =
      val provisionalPuzzle = puzzle.provisional.yes.so:
        if win.yes then -0.2f else -0.7f
      glicko._1.average(glicko._2, (weightOf(angle, win) + provisionalPuzzle).atLeast(0.1f))

    def puzzle(angle: PuzzleAngle, win: PuzzleWin, glicko: (Glicko, Glicko), player: Glicko) =
      if player.clueless then glicko._1
      else glicko._1.average(glicko._2, weightOf(angle, win))
