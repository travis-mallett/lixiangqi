package lila.threeKingdoms

import scala.concurrent.Await
import reactivemongo.api.AsyncDriver
import lila.db.dsl.{ *, given }

class LocalCompletionTest extends munit.FunSuite:
  import BSONHandlers.given

  override val munitTimeout = scala.concurrent.duration.Duration(120, "seconds")
  private given Executor = scala.concurrent.ExecutionContext.global
  private def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)
  private val users = Vector(UserId("wei"), UserId("wu"), UserId("shu"))
  private val offerId = GameId("seek0001")
  private val events = Vector(RecordedAction("resign", Kingdom.Shu, 2000L, Vector.fill(3)(900000L)))
  private def result(scope: String = "session-one", at: Long = 3000L, level: Int = 2) =
    LocalCompletion(
      Kingdom.Shu,
      level,
      ClockConfig(),
      events,
      at,
      submission = Some(LocalCompletion.Submission(offerId.value, scope))
    ).toOption.get

  test("a receipt identifies the submitted game and guest independently of server time"):
    val key = result().receipt.get
    assertEquals(key.length, 64)
    assertEquals(result(at = 4000L).receipt, Some(key))
    assertNotEquals(result(level = 3).receipt, Some(key))
    assertNotEquals(result(scope = "session-two").receipt, Some(key))
    assertEquals(LocalCompletion(Kingdom.Shu, 2, ClockConfig(), events, 3000L).toOption.get.receipt, None)

  private def withDatabase(run: (GameRepo, GameMaker, Coll, ChallengeApi) => Unit): Unit =
    val driver = new AsyncDriver()
    val name = "three_kingdoms_test_" + java.util.UUID.randomUUID().toString.replace("-", "")
    val uri = sys.env("LIXIANGQI_THREE_KINGDOMS_TEST_URI").stripSuffix("/") + "/" + name
    val system = org.apache.pekko.actor.ActorSystem("local-completion")
    given Scheduler = system.scheduler
    try
      val connection = waitFor(reactivemongo.api.MongoConnection.fromString(uri).flatMap(driver.connect(_)))
      val db = waitFor(connection.database(name))
      try
        val challenges: Coll = db.collection("challenges")
        val games = GameRepo(db.collection("games"))
        val maker = GameMaker(games, challenges)
        val firstAttempt = new java.util.concurrent.atomic.AtomicBoolean(true)
        val players = new ChallengePlayers:
          def allowed(c: KingdomChallenge) =
            if c.id == GameId("retry001") && firstAttempt.getAndSet(false) then fufail("retry later")
            else fuTrue
          def notifyPlayers(c: KingdomChallenge) = funit
          def markRead(user: UserId, id: GameId) = funit
        run(games, maker, challenges, ChallengeApi(challenges, maker, players))
      finally
        assert(db.name.startsWith("three_kingdoms_test_"))
        waitFor(db.drop())
    finally
      waitFor(driver.close())
      waitFor(system.terminate())

  private def offer =
    KingdomChallenge(
      offerId,
      users.head,
      users.take(2),
      users.take(2).toSet,
      ClockConfig(),
      nowInstant,
      nowInstant.plusSeconds(600),
      openSeek = Some(true),
      notifyPending = false
    )

  if sys.env.contains("LIXIANGQI_THREE_KINGDOMS_TEST_URI") then
    test("guest retries share one server ID and the last player can still join the advertised game"):
      withDatabase: (games, maker, challenges, api) =>
        waitFor(challenges.insert.one(offer))
        val saved = waitFor(Future.traverse(List(3000L, 4000L))(at => maker.completeLocal(result(at = at))))
        val id = saved.head.id
        assertNotEquals(id, offerId)
        assertEquals(saved.map(_.id).distinct, List(id))
        assertEquals(waitFor(games.coll.countSel($empty)), 1)
        val doc = waitFor(games.coll.byId[Bdoc](id)).get
        assertEquals(doc.getAsOpt[String]("localReceipt"), result().receipt)
        assertNotEquals(waitFor(maker.completeLocal(result("session-two"))).id, id)
        assertEquals(waitFor(api.join(offerId, users.last)).toOption.get.status, "started")
        val game = waitFor(games.byId(offerId)).get
        assertEquals(game.source, "seek")
        assertEquals(game.seats.flatMap(_.userId), users)

    test("direct guest game links remain available outside the public history and TV feeds"):
      withDatabase: (games, maker, _, _) =>
        val publicGame = waitFor(maker.create(waitFor(maker.seats(users)), ClockConfig(), "friend"))
        val at = nowMillis
        val finished = publicGame
          .copy(assisted = true)
          .resign(users(1), at)
          .toOption
          .get
          .resign(users.head, at)
          .toOption
          .get
        assert(waitFor(games.save(publicGame, finished)))
        val local = waitFor(maker.completeLocal(result(at = at + 1000L)))
        assertEquals(waitFor(games.byId(local.id)).map(_.source), Some(LocalCompletion.source))
        assertEquals(waitFor(games.recentFinished).map(_.id), List(publicGame.id))
        assertEquals(waitFor(games.recentFinishedMinPlies(1)).map(_.id), Some(publicGame.id))
        assertEquals(waitFor(games.history(None, None)).map(_.id), List(publicGame.id))

    test("recovery cancels invalid starts, resumes inserted games and isolates transient errors"):
      withDatabase: (games, maker, challenges, api) =>
        def starting(id: String) = offer.claimSeat(users.last).copy(id = GameId(id))
        val saved = waitFor(maker.completeLocal(result()))
        val expired = nowInstant.minusSeconds(600)
        val bad = GameId("badstart")
        waitFor(challenges.insert.one($id(bad) ++ $doc("status" -> "starting")))
        val interrupted = starting("inserted").copy(expiresAt = expired)
        waitFor(
          maker.create(waitFor(maker.seats(users)), interrupted.config, interrupted.source, interrupted.id)
        )
        val unreadable = starting("badgame1")
        waitFor(games.coll.insert.one($id(unreadable.id) ++ $doc("revision" -> 1)))
        val cancelled = List(
          unreadable,
          starting(saved.id.value),
          starting("expired1").copy(expiresAt = expired),
          starting("timeout1").copy(startingAt = Some(expired)),
          starting("missing1").copy(accepted = Set.empty)
        )
        val retry = starting("retry001")
        val valid = starting("waiting1").copy(startingAt = None)
        (cancelled ++ List(retry, interrupted, valid)).foreach(c => waitFor(challenges.insert.one(c)))
        waitFor(api.recover())
        def status(c: KingdomChallenge) = waitFor(api.byId(c.id)).get.status
        assertEquals(
          waitFor(challenges.byId[Bdoc](bad)).flatMap(_.getAsOpt[String]("status")),
          Some("cancelled")
        )
        cancelled.foreach(c => assertEquals(status(c), "cancelled"))
        assertEquals(status(interrupted), "started")
        assertEquals(status(valid), "started")
        assertEquals(waitFor(games.byId(valid.id)).map(_.source), Some("seek"))
        assertEquals(status(retry), "starting")
        waitFor(api.recover())
        assertEquals(status(retry), "started")
        assertEquals(waitFor(games.byId(saved.id)).map(_.source), Some(LocalCompletion.source))
