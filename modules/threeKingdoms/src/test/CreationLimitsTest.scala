package lila.threeKingdoms

import scala.concurrent.Await
import reactivemongo.api.{ AsyncDriver, DB }
import lila.db.dsl.{ *, given }

class CreationLimitsTest extends munit.FunSuite:
  override val munitTimeout = scala.concurrent.duration.Duration(120, "seconds")
  private given Executor = scala.concurrent.ExecutionContext.global
  private def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)
  private val owner = UserId("wei")
  private val wu = UserId("wu")
  private val shu = UserId("shu")
  private val postal = ClockConfig(0, 0, days = Some(3))

  private class Fixture(db: DB)(using Scheduler):
    val challenges: Coll = db.collection("challenges")
    val games = GameRepo(db.collection("games"))
    val notifications = new java.util.concurrent.atomic.AtomicInteger()
    private val players = new ChallengePlayers:
      def allowed(c: KingdomChallenge) = fuTrue
      def markRead(user: UserId, id: GameId) = funit
      def notifyPlayers(c: KingdomChallenge) =
        notifications.incrementAndGet()
        funit
    val makers = Vector.fill(2)(GameMaker(games, challenges))
    val clients = makers.map(ChallengeApi(challenges, _, players))
    val api = clients.head
    def seek(i: Int, creator: UserId = owner) =
      clients(i % 2).create(creator, Vector.empty, postal, None, publicSeek = true)
    def invite(i: Int, creator: UserId = owner) =
      val opponents = Vector(owner, wu, shu).filterNot(_ == creator)
      clients(i % 2).create(creator, opponents, ClockConfig(), None)
    def computer(i: Int, user: UserId = owner) =
      makers(i % 2).computer(user, Kingdom.Shu, 1, ClockConfig(0, 0))

  private def withDatabase(run: Fixture => Unit): Unit =
    val driver = new AsyncDriver()
    val name = "three_kingdoms_test_" + java.util.UUID.randomUUID().toString.replace("-", "")
    val uri = sys.env("LIXIANGQI_THREE_KINGDOMS_TEST_URI").stripSuffix("/") + "/" + name
    val system = org.apache.pekko.actor.ActorSystem("kingdom-creation")
    given Scheduler = system.scheduler
    try
      val connection = waitFor(reactivemongo.api.MongoConnection.fromString(uri).flatMap(driver.connect(_)))
      val db = waitFor(connection.database(name))
      try run(new Fixture(db))
      finally
        assert(db.name.startsWith("three_kingdoms_test_"))
        waitFor(db.drop())
    finally
      waitFor(driver.close())
      waitFor(system.terminate())

  if sys.env.contains("LIXIANGQI_THREE_KINGDOMS_TEST_URI") then
    test("concurrent public offers admit only three per creator, and a partial join keeps its place"):
      withDatabase: f =>
        val results = waitFor(Future.traverse((0 until 8).toList)(i => f.seek(i)))
        val created = results.flatMap(_.toOption)
        assertEquals(created.size, 3)
        assertEquals(results.flatMap(_.left.toOption), List.fill(5)("challengeLimit"))
        assertEquals(waitFor(f.api.publicOffers(None)).map(_.id).toSet, created.map(_.id).toSet)
        assertEquals(f.notifications.get(), 0)
        val id = created.head.id
        assertEquals(waitFor(f.api.join(id, wu)).toOption.get.status, "pending")
        assertEquals(waitFor(f.seek(0)), Left("challengeLimit"))
        assert(waitFor(f.seek(0, wu)).isRight)
        assertEquals(waitFor(f.api.join(id, shu)).toOption.get.status, "started")
        assert(waitFor(f.seek(1)).isRight)
        assertEquals(waitFor(f.seek(0)), Left("challengeLimit"))

    test("direct invites have their own limit, and incoming invitations leave room to create"):
      withDatabase: f =>
        val results = waitFor(Future.traverse((0 until 9).toList)(i => f.invite(i)))
        val created = results.flatMap(_.toOption)
        assertEquals(created.size, 5)
        assertEquals(results.flatMap(_.left.toOption), List.fill(4)("challengeLimit"))
        assertEquals(f.notifications.get(), 5)
        assert(waitFor(f.invite(0, wu)).isRight)
        assert(waitFor(f.seek(1)).isRight)
        assertEquals(waitFor(f.api.answer(created.head.id, wu, true)).toOption.get.status, "pending")
        assertEquals(waitFor(f.invite(1)), Left("challengeLimit"))
        assertEquals(waitFor(f.api.answer(created.head.id, shu, false)).toOption.get.status, "declined")
        assert(waitFor(f.invite(0)).isRight)
        assertEquals(waitFor(f.invite(1)), Left("challengeLimit"))

    test("expired and cancelled invitations and offers release capacity without waiting for cleanup"):
      withDatabase: f =>
        val offers = List.tabulate(3)(i => waitFor(f.seek(i)).toOption.get)
        val invites = List.tabulate(5)(i => waitFor(f.invite(i)).toOption.get)
        for c <- List(offers.head, invites.head) do
          waitFor(f.challenges.update.one($id(c.id), $set("expiresAt" -> nowInstant.minusSeconds(1))))
        assert(waitFor(f.invite(1)).isRight)
        assert(waitFor(f.seek(1)).isRight)
        assertEquals(waitFor(f.invite(0)), Left("challengeLimit"))
        assertEquals(waitFor(f.seek(0)), Left("challengeLimit"))
        waitFor(f.api.removeByUser(owner))
        assert(waitFor(f.invite(0)).isRight)
        assert(waitFor(f.seek(0)).isRight)

    test("five unfinished computer games per player, independently of friend games and invitations"):
      withDatabase: f =>
        val seats = waitFor(f.makers.head.seats(Vector(owner, wu, shu)))
        waitFor(f.makers.head.create(seats, ClockConfig(), "friend"))
        assert(waitFor(f.invite(0)).isRight)
        val games = waitFor(Future.traverse((0 until 9).toList)(i => f.computer(i))).flatten
        assertEquals(games.size, 5)
        assert(games.forall(_.botHost.contains(owner)))
        assertEquals(waitFor(f.computer(1)), None)
        assert(waitFor(f.computer(1, wu)).isDefined)
        val current = games.head
        val finished = current.resign(owner, nowMillis).toOption.get
        assert(finished.position.finished)
        assert(waitFor(f.games.save(current, finished)))
        assert(waitFor(f.computer(0)).isDefined)
        assertEquals(waitFor(f.computer(1)), None)
