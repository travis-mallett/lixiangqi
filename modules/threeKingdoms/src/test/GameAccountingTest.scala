package lila.threeKingdoms

import scala.concurrent.Await
import reactivemongo.api.AsyncDriver
import lila.db.dsl.{ *, given }

class GameAccountingTest extends munit.FunSuite:
  override val munitTimeout = scala.concurrent.duration.Duration(120, "seconds")

  if sys.env.contains("LIXIANGQI_THREE_KINGDOMS_TEST_URI") then
    test("two active browsers finishing the same bot turn persist exactly one reply"):
      given Executor = scala.concurrent.ExecutionContext.global
      def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)
      val driver = new AsyncDriver()
      val name = "three_kingdoms_test_" + java.util.UUID.randomUUID().toString.replace("-", "")
      val uri = sys.env("LIXIANGQI_THREE_KINGDOMS_TEST_URI").stripSuffix("/") + "/" + name
      val db = waitFor(
        waitFor(reactivemongo.api.MongoConnection.fromString(uri).flatMap(driver.connect(_))).database(name)
      )
      val repo = GameRepo(db.collection("games"))
      val now = nowInstant
      val users = Vector(UserId("wei"), UserId("wu"))
      val game = KingdomGame(
        GameId("botrace1"),
        users.map(id => Seat(Some(id), None)) :+ Seat(None, Some(1)),
        Position.initial,
        Position.initial,
        ClockState.start(ClockConfig(0, 0), now.toEpochMilli),
        now,
        now
      )
      try
        waitFor(repo.insert(game))
        val replies = users
          .zip(Rules.legalMoves(game.position))
          .map: (user, move) =>
            game.move(user, move.key, game.botHostFallbackAt.get).toOption.get
        val saved = waitFor(Future.traverse(replies)(repo.save(game, _)))
        assertEquals(saved.count(identity), 1)
        val winner = waitFor(repo.byId(game.id)).get
        assertEquals(winner.revision, 1)
        assertEquals(winner.events, replies(saved.indexOf(true)).events)
        assertEquals(KingdomGame.replay(winner.initial, winner.events), Right(winner.position))
      finally
        waitFor(db.drop())
        waitFor(driver.close())

    test("concurrent settlement counts each friend game once"):
      given Executor = scala.concurrent.ExecutionContext.global
      val driver = new AsyncDriver()
      def waitFor[A](f: Fu[A]): A = Await.result(f, 40.seconds)
      val name = "three_kingdoms_test_" + java.util.UUID.randomUUID().toString.replace("-", "")
      val uri = sys.env("LIXIANGQI_THREE_KINGDOMS_TEST_URI").stripSuffix("/") + "/" + name
      val connection = waitFor(reactivemongo.api.MongoConnection.fromString(uri).flatMap(driver.connect(_)))
      val db = waitFor(connection.database(name))
      val games = GameRepo(db.collection("games"))
      val users: Coll = db.collection("users")
      val accounting = GameAccounting(games, new lila.user.UserRepo(users))
      val ids = Vector(UserId("wei"), UserId("wu"), UserId("shu"))
      val now = java.time.Instant.now()
      val initial = KingdomGame(
        GameId("testgame"),
        ids.map(id => Seat(Some(id), None)),
        Position.initial,
        Position.initial,
        ClockState.start(ClockConfig(), now.toEpochMilli),
        now,
        now
      )
      val finished = initial
        .copy(assisted = true)
        .resign(ids(1), now.toEpochMilli)
        .toOption
        .get
        .resign(ids(0), now.toEpochMilli)
        .toOption
        .get
      try
        waitFor(games.coll.create())
        waitFor(users.create())
        ids.foreach(id => waitFor(users.insert.one($id(id))))
        waitFor(games.insert(finished))
        waitFor(Future.sequence(List.fill(2)(accounting.finish(finished))))
        waitFor(accounting.finish(finished))
        for (id, index) <- ids.zipWithIndex do
          val user = waitFor(users.byId[Bdoc](id)).get
          val counts = user.getAsOpt[Bdoc]("count").get
          assertEquals(counts.int("game"), Some(1))
          assertEquals(counts.int("rated").getOrElse(0), 0)
          assertEquals(counts.int(if index == 2 then "win" else "loss"), Some(1))
        assertEquals(
          waitFor(games.coll.byId[Bdoc](finished.id)).get.getAsOpt[Boolean]("accounted"),
          Some(true)
        )
      finally
        assert(db.name.startsWith("three_kingdoms_test_"))
        waitFor(db.drop())
        waitFor(driver.close())
