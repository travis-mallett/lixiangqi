package lila.puzzle

import scala.collection.mutable
import scala.concurrent.Await
import reactivemongo.api.{ AsyncDriver, DB, MongoConnection, WriteConcern }
import reactivemongo.api.bson.*

import chess.rating.glicko.Glicko
import lila.core.history.{ HistoryDays, PuzzleObjective }
import lila.core.perf.Perf
import lila.db.dsl.{ *, given }

/** Offline, writer-gated replay to backfill puzzle2_user_stats and split mate/tactic rating history. The
  * shell wrapper verifies recovery archives before apply.
  */
object PuzzleStatsMigration:
  val marker = "puzzle_stats_v1"
  private given Executor = scala.concurrent.ExecutionContext.global
  private def await[A](f: Fu[A]): A = Await.result(f, 120.seconds)

  final case class PuzzleSnapshot(
      id: PuzzleId,
      objective: PuzzleObjective,
      themes: Set[PuzzleTheme.Key],
      glicko: Glicko,
      plays: Int
  )

  final case class RoundSnapshot(
      userId: UserId,
      puzzleId: PuzzleId,
      firstWin: Boolean,
      date: Instant,
      angle: PuzzleAngle
  )

  final case class UserReplayResult(
      userId: UserId,
      stats: UserPuzzleStats,
      mateDays: List[(Int, Int)],
      tacticDays: List[(Int, Int)]
  )

  final case class ReplaySummary(
      users: List[UserReplayResult],
      processedRounds: Int,
      skippedLichessRounds: Int,
      skippedDeletedUserRounds: Int,
      skippedMissingPuzzleRounds: Int
  )

  def main(args: Array[String]): Unit =
    require(
      args.length == 3 && Set("preview", "apply")(args(0)),
      "Expected preview|apply, Mongo URI, database"
    )
    val driver = new AsyncDriver()
    try
      val connection = await(MongoConnection.fromString(args(1)).flatMap(driver.connect(_)))
      run(await(connection.database(args(2))), args(0) == "apply")
    finally await(driver.close())

  def replay(
      puzzles: Map[PuzzleId, PuzzleSnapshot],
      userCreatedAt: Map[UserId, Instant],
      ratedUsers: Set[UserId],
      rounds: Iterable[RoundSnapshot]
  ): ReplaySummary =
    var skippedLichess = 0
    var skippedDeletedUser = 0
    var skippedMissingPuzzle = 0
    val byUser = mutable.HashMap.empty[UserId, mutable.ArrayBuffer[RoundSnapshot]]
    rounds.foreach: r =>
      if r.userId == UserId.lichess then skippedLichess += 1
      else if !userCreatedAt.contains(r.userId) then skippedDeletedUser += 1
      else if !puzzles.contains(r.puzzleId) then skippedMissingPuzzle += 1
      else byUser.getOrElseUpdate(r.userId, mutable.ArrayBuffer.empty) += r

    var processedRounds = 0
    val results = byUser.keys.toList
      .sortBy(_.value)
      .map: userId =>
        val createdAt = userCreatedAt(userId)
        val userRounds = byUser(userId).sortBy(r => (r.date, r.puzzleId.value))
        val hasRated = ratedUsers(userId)
        var mix = WinRate.empty
        val themes = mutable.HashMap.empty[String, WinRate]
        val categories = mutable.HashMap.empty[String, WinRate]
        val sections = mutable.HashMap.empty[String, WinRate]
        var matePerf: Option[Perf] = None
        var tacticPerf: Option[Perf] = None
        val mateDays = mutable.HashMap.empty[Int, Int]
        val tacticDays = mutable.HashMap.empty[Int, Int]

        userRounds.foreach: round =>
          processedRounds += 1
          val puzzle = puzzles(round.puzzleId)
          mix = mix.add(round.firstWin)
          val visible = puzzle.themes.filter(PuzzleTheme.visibleKeys)
          visible.foreach: t =>
            themes.updateWith(t.value)(prev => Some(prev.getOrElse(WinRate.empty).add(round.firstWin)))
          PuzzleTheme
            .matchingCategories(visible)
            .foreach: c =>
              categories.updateWith(c)(prev => Some(prev.getOrElse(WinRate.empty).add(round.firstWin)))
          PuzzleTheme
            .matchingSections(visible)
            .foreach: s =>
              sections.updateWith(s)(prev => Some(prev.getOrElse(WinRate.empty).add(round.firstWin)))

          if hasRated then
            val days = HistoryDays.between(createdAt, round.date)
            puzzle.objective match
              case PuzzleObjective.Mate =>
                val base =
                  PuzzleFinisher.advanceDeviation(matePerf.getOrElse(lila.rating.Perf.default), round.date)
                val next = PuzzleFinisher.computePlayerPerf(
                  base,
                  puzzle.glicko,
                  puzzle.plays,
                  round.angle,
                  PuzzleWin(round.firstWin),
                  round.date,
                  puzzle.id.value
                )
                matePerf = Some(next)
                mateDays(days) = next.intRating.value
              case PuzzleObjective.Tactic =>
                val base =
                  PuzzleFinisher.advanceDeviation(tacticPerf.getOrElse(lila.rating.Perf.default), round.date)
                val next = PuzzleFinisher.computePlayerPerf(
                  base,
                  puzzle.glicko,
                  puzzle.plays,
                  round.angle,
                  PuzzleWin(round.firstWin),
                  round.date,
                  puzzle.id.value
                )
                tacticPerf = Some(next)
                tacticDays(days) = next.intRating.value

        UserReplayResult(
          userId = userId,
          stats = UserPuzzleStats(
            matePerf = matePerf,
            tacticPerf = tacticPerf,
            mix = mix,
            themes = themes.toMap,
            categories = categories.toMap,
            sections = sections.toMap
          ),
          mateDays = mateDays.toList.sortBy(_._1),
          tacticDays = tacticDays.toList.sortBy(_._1)
        )

    ReplaySummary(
      users = results,
      processedRounds = processedRounds,
      skippedLichessRounds = skippedLichess,
      skippedDeletedUserRounds = skippedDeletedUser,
      skippedMissingPuzzleRounds = skippedMissingPuzzle
    )

  def run(db: DB, applyWrites: Boolean): Unit =
    import lila.rating.Glicko.glickoHandler
    def coll(name: String): Coll = db.collection(name)
    def docs(name: String, selector: Bdoc = $empty, projection: Option[Bdoc]) = await(
      coll(name).find(selector, projection).cursor[Bdoc]().listAll()
    )

    if await(coll("schema_migration").exists($id(marker) ++ $doc("state" -> "complete"))) then
      println("Puzzle stats migration already complete")
      return

    var skippedPuzzles = 0
    val puzzlesBuilder = Map.newBuilder[PuzzleId, PuzzleSnapshot]
    docs(
      "puzzle2_puzzle",
      projection = Some(
        $doc(
          "_id" -> true,
          "themes" -> true,
          "glicko" -> true,
          "plays" -> true,
          "playback.objective" -> true
        )
      )
    ).foreach: doc =>
      val parsed = for
        id <- doc.getAsOpt[PuzzleId]("_id")
        playback <- doc.child("playback")
        objStr <- playback.getAsOpt[String]("objective")
        objective <- PuzzleObjective.from(objStr)
        glicko <- doc.getAsOpt[Glicko]("glicko")
      yield PuzzleSnapshot(
        id = id,
        objective = objective,
        themes = doc.getAsOpt[Set[PuzzleTheme.Key]]("themes").getOrElse(Set.empty),
        glicko = glicko,
        plays = doc.getAsOpt[Int]("plays").getOrElse(0)
      )
      parsed match
        case Some(snapshot) => puzzlesBuilder += snapshot.id -> snapshot
        case None => skippedPuzzles += 1
    val puzzles = puzzlesBuilder.result()

    val userCreatedAt = docs(
      "user4",
      projection = Some($doc("_id" -> true, "createdAt" -> true))
    ).flatMap: doc =>
      for
        id <- doc.getAsOpt[UserId]("_id")
        createdAt <- doc.getAsOpt[Instant]("createdAt")
      yield id -> createdAt
    .toMap

    val ratedFromPerfs = docs(
      "user_perf",
      $doc("puzzle.nb" -> $doc("$gt" -> 0)),
      projection = Some($doc("_id" -> true))
    ).flatMap(_.getAsOpt[UserId]("_id")).toSet

    val ratedFromHistory = docs(
      "history4",
      $doc("puzzle" -> $doc("$exists" -> true)),
      projection = Some($doc("_id" -> true, "puzzle" -> true))
    ).flatMap: doc =>
      for
        id <- doc.getAsOpt[UserId]("_id")
        puzzleDoc <- doc.child("puzzle")
        if puzzleDoc.elements.nonEmpty
      yield id
    .toSet

    val ratedUsers = ratedFromPerfs ++ ratedFromHistory

    var malformedRounds = 0
    val rounds = docs(
      "puzzle2_round",
      projection = Some(
        $doc(
          "_id" -> true,
          "w" -> true,
          "first.win" -> true,
          "f" -> true,
          "d" -> true,
          "h" -> true
        )
      )
    ).flatMap: doc =>
      val parsed = for
        idStr <- doc.getAsOpt[String]("_id")
        parts = idStr.split(PuzzleRound.idSep)
        if parts.length == 2
        date <- doc.getAsOpt[Instant]("d")
      yield
        val win = doc.getAsOpt[Boolean]("w").getOrElse(false)
        val fixedAt = doc.getAsOpt[Instant]("f")
        val angle = doc.getAsOpt[String]("h").flatMap(PuzzleAngle.find).getOrElse(PuzzleAngle.mix)
        RoundSnapshot(
          userId = UserId(parts(0)),
          puzzleId = PuzzleId(parts(1)),
          firstWin = doc.child("first").flatMap(_.getAsOpt[Boolean]("win")).getOrElse(win && fixedAt.isEmpty),
          date = date,
          angle = angle
        )
      if parsed.isEmpty then malformedRounds += 1
      parsed

    require(malformedRounds == 0, s"Unexpected malformed puzzle2_round documents: $malformedRounds")

    val summary = replay(puzzles, userCreatedAt, ratedUsers, rounds)
    val mateUsers = summary.users.count(_.stats.matePerf.isDefined)
    val tacticUsers = summary.users.count(_.stats.tacticPerf.isDefined)
    println(
      s"${summary.processedRounds} rounds for ${summary.users.size} users " +
        s"($mateUsers mate, $tacticUsers tactic; " +
        s"skipped puzzles=$skippedPuzzles, lichess=${summary.skippedLichessRounds}, " +
        s"deletedUsers=${summary.skippedDeletedUserRounds}, missingPuzzles=${summary.skippedMissingPuzzleRounds})"
    )
    if !applyWrites then return

    val session = await(db.startSession())
    try
      val tx = await(
        session.startTransaction(
          Some(WriteConcern(WriteConcern.Majority, j = true, fsync = false, wtimeout = Some(10000)))
        )
      )
      def target(name: String): Coll = tx.collection(name)
      def count(name: String, selector: Bdoc = $empty): Int =
        val collection = target(name)
        await(collection.aggregateOne(): framework =>
          import framework.*
          Match(selector) -> List(Count("n")))
          .flatMap(_.getAsOpt[Int]("n"))
          .getOrElse(0)

      require(
        count("puzzle2_user_stats") == 0,
        "Existing puzzle2_user_stats without migration marker; restore verified originals before retrying"
      )

      summary.users.foreach: result =>
        await(target("puzzle2_user_stats").insert.one(PuzzleStatsApi.writeStats(result.userId, result.stats)))
        val historySets = List(
          Option.when(result.mateDays.nonEmpty):
            PuzzleObjective.Mate.historyField -> $doc(result.mateDays.map((d, r) => d.toString -> $int(r)))
          ,
          Option.when(result.tacticDays.nonEmpty):
            PuzzleObjective.Tactic.historyField -> $doc(
              result.tacticDays.map((d, r) => d.toString -> $int(r))
            )
        ).flatten
        if historySets.nonEmpty then
          await(
            target("history4").update
              .one($id(result.userId), $doc("$set" -> $doc(historySets)), upsert = true)
          )

      require(count("puzzle2_user_stats") == summary.users.size, "puzzle2_user_stats count mismatch")
      summary.users.foreach: expected =>
        val stored = await(target("puzzle2_user_stats").byId[Bdoc](expected.userId)).getOrElse:
          throw new IllegalStateException(s"Missing puzzle2_user_stats for ${expected.userId}")
        val decoded = PuzzleStatsApi.readStats(stored)
        require(
          decoded.mix == expected.stats.mix &&
            decoded.themes == expected.stats.themes &&
            decoded.categories == expected.stats.categories &&
            decoded.sections == expected.stats.sections &&
            PuzzleStatsApi.readStoredPerfRaw(stored, PuzzleObjective.Mate) == expected.stats.matePerf &&
            PuzzleStatsApi.readStoredPerfRaw(stored, PuzzleObjective.Tactic) == expected.stats.tacticPerf,
          s"Replayed puzzle stats mismatch for ${expected.userId}"
        )
        if expected.mateDays.nonEmpty || expected.tacticDays.nonEmpty then
          val hDoc = await(target("history4").byId[Bdoc](expected.userId)).getOrElse:
            throw new IllegalStateException(s"Missing history4 for ${expected.userId}")
          if expected.mateDays.nonEmpty then
            val storedMate = hDoc
              .child(PuzzleObjective.Mate.historyField)
              .map(
                _.elements.collect { case BSONElement(k, BSONInteger(v)) => k.toInt -> v }.sortBy(_._1).toList
              )
              .getOrElse(Nil)
            require(
              storedMate == expected.mateDays,
              s"Replayed puzzleMate history mismatch for ${expected.userId}"
            )
          if expected.tacticDays.nonEmpty then
            val storedTactic = hDoc
              .child(PuzzleObjective.Tactic.historyField)
              .map(
                _.elements.collect { case BSONElement(k, BSONInteger(v)) => k.toInt -> v }.sortBy(_._1).toList
              )
              .getOrElse(Nil)
            require(
              storedTactic == expected.tacticDays,
              s"Replayed puzzleTactic history mismatch for ${expected.userId}"
            )

      await(
        target("schema_migration").insert.one(
          $id(marker) ++ $doc(
            "state" -> "complete",
            "at" -> nowInstant,
            "users" -> summary.users.size,
            "rounds" -> summary.processedRounds,
            "mateUsers" -> mateUsers,
            "tacticUsers" -> tacticUsers
          )
        )
      )
      await(tx.commitTransaction())
    catch
      case error: Throwable =>
        await(session.abortTransaction().recover { case _ => session })
        throw error
    finally await(session.endSession())
