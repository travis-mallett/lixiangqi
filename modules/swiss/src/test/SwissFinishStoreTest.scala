package lila.swiss

import chess.{ Clock, IntRating, Rated }
import chess.rating.RatingProvisional
import scala.concurrent.Await
import reactivemongo.api.AsyncDriver
import lila.db.dsl.{ *, given }

final class SwissFinishStoreTest extends munit.FunSuite:
  import BsonHandlers.given
  private val eventId = SwissId("swiss001")

  private def event(round: Int, players: Int) = Swiss(
    id = eventId,
    name = "象棋大赛",
    clock = Clock.Config(Clock.LimitSeconds(300), Clock.IncrementSeconds(0)),
    variant = chess.variant.Standard,
    round = SwissRoundNumber(round),
    nbPlayers = players,
    nbOngoing = 0,
    createdAt = nowInstant,
    createdBy = UserId("organizer"),
    teamId = TeamId("river-club"),
    startsAt = nowInstant,
    nextRoundAt = None,
    finishedAt = None,
    settings = Swiss.Settings(
      nbRounds = 3,
      rated = Rated.No,
      description = None,
      payouts = None,
      position = None,
      conditions = SwissCondition.All.empty,
      roundInterval = 1.minute,
      forbiddenPairings = "",
      manualPairings = ""
    )
  )

  private def player(id: UserId, rating: Int) = SwissPlayer(
    id = SwissPlayer.makeId(eventId, id),
    swissId = eventId,
    userId = id,
    rating = IntRating(rating),
    provisional = RatingProvisional.No,
    points = SwissPoints.fromDoubled(0),
    tieBreak = Swiss.TieBreak(0),
    performance = None,
    score = Swiss.Score(0),
    absent = false,
    byes = Set.empty
  )

  test("completion retry cannot start a new round or reopen registration"):
    val live = event(1, 4)
    assert(live.isEnterable)
    assert(!live.isFinishing)
    assert(!live.copy(nextRoundAt = nowInstant.some).isFinishing)
    val last = event(3, 4)
    assert(!last.copy(nbOngoing = 1).isFinishing)
    assert(last.copy(nextRoundAt = nowInstant.some).isFinishing)
    assert(!last.copy(nextRoundAt = nowInstant.some, finishedAt = nowInstant.some).isFinishing)

  test("last result survives interruption, rank failure rolls back, and only one completion wins"):
    val uri = sys.env.get("LIXIANGQI_IN_PLAY_TEST_URI")
    assume(uri.isDefined)
    given Executor = scala.concurrent.ExecutionContext.global
    def await[A](f: Fu[A]): A = Await.result(f, 30.seconds)
    val system = org.apache.pekko.actor.ActorSystem("swiss-finish")
    given Scheduler = system.scheduler
    val driver = new AsyncDriver()
    try
      val connection = await(driver.connect(uri.get))
      val db = await(connection.database("swiss_finish_" + java.util.UUID.randomUUID().toString))
      try
        val mongo = new SwissMongo(
          db.collection("swiss"),
          db.collection("player"),
          db.collection("pairing"),
          db.collection("ban")
        )
        val store = new SwissFinishStore(mongo)
        val last = event(3, Swiss.maxPlayers).copy(nbOngoing = 4)
        val players = List.tabulate(last.nbPlayers)(i => player(UserId(s"user$i"), 1500))
        val scoring = new SwissScoring(mongo)
        val livePlayer = players.head
          .copy(
            points = SwissPoints.fromDoubled(1),
            tieBreak = Swiss.TieBreak(1.5),
            performance = Swiss.Performance(1800f).some
          )
          .recomputeScore
        val winner = players.head
          .copy(
            points = SwissPoints.fromDoubled(2),
            tieBreak = Swiss.TieBreak(1.75)
          )
          .recomputeScore
        val podium = winner :: players.tail
        def stored = await(mongo.player.byId[SwissPlayer](winner.id)).get
        val game = GameId("game0003")
        await(mongo.swiss.insert.one(last))
        await(mongo.player.insert.many(players.init))
        await(scoring.saveLiveScore(livePlayer))
        assertEquals(stored, livePlayer)
        // A live calculation already captured this result, but its write is delayed.
        val release = scala.concurrent.Promise[Unit]()
        val staleRefresh = release.future.flatMap(_ => scoring.saveLiveScore(livePlayer))
        await(mongo.pairing.insert.one($doc("_id" -> game, "s" -> eventId, "r" -> 3, "t" -> true)))
        val other = GameId("game0004")
        await(mongo.pairing.insert.one($doc("_id" -> other, "s" -> eventId, "r" -> 3, "t" -> true)))
        // A failure after updating the pairing rolls it back for the checker.
        intercept[IllegalArgumentException](
          await(store.recordFinal(last.copy(nextRoundAt = nowInstant.some), game, Right(None), None))
        )
        assertEquals(await(mongo.pairing.countSel($doc("t" -> true))), 2)
        // Two independent clients with divergent stale counters, released together.
        val start = scala.concurrent.Promise[Unit]()
        val first = start.future.flatMap(_ => store.recordFinal(last, game, Right(None), None))
        val second = start.future.flatMap(_ =>
          new SwissFinishStore(mongo).recordFinal(last.copy(nbOngoing = 0), other, Right(None), None)
        )
        start.success(())
        val recorded = await(first.zip(second))
        assertEquals(List(recorded._1, recorded._2).flatten.sorted, List(0, 1))
        assertEquals(await(mongo.pairing.countSel($doc("t" -> true))), 0)
        def current = await(mongo.swiss.byId[Swiss](eventId)).get
        val pending = current
        assert(pending.isFinishing)
        assertEquals(pending.nbOngoing, 0)
        assertEquals(await(store.recordFinal(last, game, Right(None), None)), None)
        intercept[IllegalArgumentException](await(store.commit(pending, podium)))
        assert(current.isFinishing)
        assertEquals(stored, livePlayer)
        assertEquals(await(mongo.player.countSel($doc("fr".$exists(true)))), 0)
        await(mongo.player.insert.one(players.last))
        val retry = new SwissFinishStore(mongo)
        // Erasure saw a live result. Commit the final placements before it replaces that player.
        val anonymous = UserId("!hidden01")
        val read = scala.concurrent.Promise[Unit]()
        val resume = scala.concurrent.Promise[UserId]()
        await(mongo.pairing.updateField($id(game), "p", List(winner.userId, players(1).userId)))
        val erasing = store.anonymize(
          eventId,
          winner.userId, {
            read.trySuccess(())
            scala.concurrent.blocking(await(resume.future))
          }
        )
        await(read.future)
        assert(await(retry.commit(current, podium)))
        assertEquals(stored, winner.copy(finalRank = Some(1)))
        release.success(())
        await(staleRefresh)
        assertEquals(stored, winner.copy(finalRank = Some(1)))
        assert(current.isFinished)
        assert(current.nextRoundAt.isEmpty)
        assertEquals(current.winnerId, Some(players.head.userId))
        assert(!await(retry.commit(pending, players.reverse)))
        assertEquals(stored, winner.copy(finalRank = Some(1)))
        val order =
          await(mongo.player.find($doc("s" -> eventId)).sort($sort.asc("fr")).cursor[SwissPlayer]().listAll())
        assertEquals(order.map(_.userId), players.map(_.userId))
        assertEquals(order.flatMap(_.finalRank), (1 to last.nbPlayers).toList)

        resume.success(anonymous)
        await(erasing)
        def replacement = await(mongo.player.byId[SwissPlayer](SwissPlayer.makeId(eventId, anonymous)))
        val erasedWinner = winner.copy(
          id = SwissPlayer.makeId(eventId, anonymous),
          userId = anonymous,
          finalRank = Some(1)
        )
        assertEquals(replacement, Some(erasedWinner))
        assertEquals(current.winnerId, Some(UserId.ghost))
        assertEquals(await(mongo.player.byId[SwissPlayer](winner.id)), None)
        assertEquals(await(mongo.pairing.countSel($doc("p" -> anonymous))), 1)
        assertEquals(await(mongo.pairing.countSel($doc("p" -> winner.userId))), 0)
        await(store.anonymize(eventId, winner.userId, UserId("!ignored1")))
        assertEquals(replacement, Some(erasedWinner))
        assertEquals(await(mongo.player.countSel($doc("s" -> eventId))), last.nbPlayers)

        // An ID collision cannot lose the old row or split it from its pairings.
        val runner = players(1)
        await(store.anonymize(eventId, runner.userId, anonymous).failed)
        assertEquals(await(mongo.player.byId[SwissPlayer](runner.id)), Some(runner.copy(finalRank = Some(2))))
        assertEquals(await(mongo.pairing.countSel($doc("p" -> runner.userId))), 1)
        assertEquals(replacement, Some(erasedWinner))
        val bronze = players(2)
        val third = UserId("!hidden03")
        await(mongo.player.updateField($id(bronze.id), "extra", "retain"))
        await(store.anonymize(eventId, bronze.userId, third))
        val renamed = SwissPlayer.makeId(eventId, third)
        assertEquals(
          await(mongo.player.byId[Bdoc](renamed)).flatMap(_.getAsOpt[String]("extra")),
          Some("retain")
        )
        val ranked = await(
          mongo.player
            .find($doc("s" -> eventId))
            .sort(SwissPlayer.Fields.rankingSort)
            .cursor[SwissPlayer]()
            .listAll()
        )
        assertEquals(ranked.flatMap(_.finalRank), (1 to last.nbPlayers).toList)
        assertEquals(ranked(2).userId, third)

        // Reverse order: a finish prepared before erasure must retry against the new roster.
        val secondId = SwissId("erasure2")
        val queued = event(3, 2).copy(id = secondId, nextRoundAt = nowInstant.some)
        def atSecond(p: SwissPlayer) = p.copy(swissId = secondId, id = SwissPlayer.makeId(secondId, p.userId))
        val original = List(winner, runner).map(atSecond)
        await(mongo.swiss.insert.one(queued))
        await(mongo.player.insert.many(original))
        await(store.anonymize(secondId, winner.userId, anonymous))
        intercept[IllegalArgumentException](await(store.commit(queued, original)))
        assert(await(mongo.swiss.byId[Swiss](secondId)).exists(_.isFinishing))
        assertEquals(await(mongo.player.countSel($doc("s" -> secondId, "fr".$exists(true)))), 0)
        val after = atSecond(erasedWinner.copy(finalRank = None))
        assert(await(store.commit(queued, after :: original.tail)))
        assertEquals(await(mongo.swiss.byId[Swiss](secondId)).flatMap(_.winnerId), Some(UserId.ghost))
        assertEquals(await(mongo.player.byId[SwissPlayer](after.id)).flatMap(_.finalRank), Some(1))

        val manual = event(1, 2).copy(id = SwissId("manual01"), nbOngoing = 1)
        await(mongo.swiss.insert.one(manual))
        await(mongo.pairing.insert.one($doc("_id" -> "manual01", "s" -> manual.id, "t" -> true)))
        assert(!await(store.schedule(manual.copy(nbOngoing = 0), cancel = false)))
        assertEquals(await(mongo.pairing.countSel($doc("t" -> true))), 1)
        assert(await(store.schedule(manual, cancel = true)))
        val canceled = await(mongo.swiss.byId[Swiss](manual.id)).get
        assert(canceled.isFinishing)
        assertEquals(canceled.settings.nbRounds, 1)
        assert(!canceled.acceptsChanges)
        assertEquals(await(mongo.pairing.countSel($doc("t" -> true))), 0)
      finally await(db.drop())
    finally
      await(driver.close())
      await(system.terminate())
