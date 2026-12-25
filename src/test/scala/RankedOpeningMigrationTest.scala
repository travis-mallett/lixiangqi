package lila.app
package mashup

import scala.concurrent.Await
import reactivemongo.api.AsyncDriver
import reactivemongo.api.bson.*
import chess.{ ByColor, Status }
import lila.core.game.Source
import lila.core.rank.{ RankDiff, RankTrackId }
import lila.db.dsl.{ *, given }
import lila.game.BSONHandlers.gameHandler
import lila.rating.RankPolicy
import lila.rating.UserPerfs.rankPerfHandler
import lila.xiangqi.{ Xiangqi, XiangqiRules }

class RankedOpeningMigrationTest extends munit.FunSuite:
  override val munitTimeout = scala.concurrent.duration.Duration(120, "seconds")
  sys.env
    .get("LIXIANGQI_VARIANT_STATS_TEST_URI")
    .foreach: uri =>
      test("repair zero and one ply, preserve unrelated results and rebuild settled ranks exactly once"):
        given Executor = scala.concurrent.ExecutionContext.global
        def waitFor[A](f: Fu[A]): A = Await.result(f, 60.seconds)
        val driver = new AsyncDriver()
        val name = "opening_test_" + java.util.UUID.randomUUID().toString.replace("-", "")
        val db = waitFor(waitFor(driver.connect(uri)).database(name))
        def coll(name: String): Coll = db.collection(name)
        def get(name: String, id: String) = waitFor(coll(name).byId[Bdoc](id)).get
        def insert(name: String, doc: Bdoc): Unit = waitFor(coll(name).insert.one(doc))
        val users = ByColor(UserId("alice"), UserId("bob"))
        val track = RankTrackId.xiangqi
        val policy = RankPolicy(track)
        val now = java.time.Instant.parse("2026-12-01T00:00:00Z")
        var perfs = ByColor(policy.initial, policy.initial)
        def record(
            id: String,
            plies: Int,
            day: Int,
            status: Status,
            winner: Option[chess.Color],
            settled: Boolean = false,
            rated: Boolean = true
        ): Bdoc =
          val at = now.plusSeconds(day * 86400L)
          val position = (0 until plies).foldLeft(Xiangqi.Game.initial): (g, _) =>
            g.applyMove(XiangqiRules.move(g, g.state.legalMoves.head).toOption.get).toOption.get
          val stakes = policy
            .settle(policy.snapshot(perfs.white), policy.snapshot(perfs.black), chess.Outcome(winner))
            .toOption
            .get
          val players = users.mapWithColor: (color, user) =>
            val before = policy.snapshot(perfs(color))
            val snapshot = if settled then
              val next = policy.applyResult(
                perfs(color),
                color.fold(stakes.red, stakes.black),
                winner.contains(color),
                false,
                at,
                GameId(id)
              )
              perfs = perfs.update(color, _ => next)
              before.copy(diff = next.settlement(GameId(id)), after = Some(policy.catalog.code(next.score)))
            else before
            lila.game.Player.make(color, user, snapshot)
          val game = lila.core.game
            .newGame(position, players, chess.Rated.No, Source.Pool, None)
            .sloppy
            .copy(
              id = GameId(id),
              rated = chess.Rated(rated),
              rankTrack = Option.when(rated)(track),
              status = status,
              createdAt = now,
              movedAt = at,
              completedAt = Option.when(status != Status.Started)(at)
            )
          val doc =
            gameHandler.writeTry(game).get ++ $doc("w" -> winner.map(_.white), "wid" -> winner.map(users(_)))
          insert("game5", doc)
          doc
        try
          val early = record("zero0001", 0, 1, Status.Outoftime, Some(chess.Black))
          val forfeits = List("tid", "iid").map: field =>
            val id = field + "00001"
            val doc = (early -- "_id" -- "us" -- "wid") ++ $id(id) ++ $doc(
              field -> "event001",
              "us" -> List("carol", "dave"),
              "wid" -> "dave"
            )
            insert("game5", doc)
            id -> doc
          val first = record("one00001", 1, 2, Status.Outoftime, Some(chess.White), settled = true)
          val second = record("two00001", 2, 3, Status.Outoftime, Some(chess.Black), settled = true)
          val casual = record("casual01", 1, 4, Status.Resign, Some(chess.White), rated = false)
          val active = record("active01", 1, 5, Status.Started, None)
          val aborted = record("abort001", 0, 6, Status.Aborted, None)
          users.all.foreach: user =>
            val perf = if user == users.white then perfs.white else perfs.black
            insert(
              "user4",
              $id(user) ++ $doc("count" -> $doc("game" -> 4, "rated" -> 3, "win" -> 2, "loss" -> 2))
            )
            insert(
              "user_perf",
              $id(user) ++ $doc(
                "puzzle" -> 42,
                "ranks" -> $doc("xiangqi" -> perf),
                "rankHistory" -> $doc(
                  "xiangqi" -> $doc("2026-12-03" -> perf.recent.last.value, "2026-12-04" -> perf.score.value)
                )
              )
            )
          val pair = $id("alice/bob") ++ $doc("s1" -> 20, "s2" -> 20)
          insert("crosstable2", pair ++ $doc("r" -> List("zero0001-", "one00001", "two00001-", "casual01")))
          insert("matchup", pair ++ $doc("d" -> now))
          RankedOpeningMigration.run(db, false)
          assertEquals(get("game5", "zero0001"), early)
          assertEquals(get("game5", "one00001"), first)
          assertEquals(waitFor(coll("schema_migration").countSel($empty)), 0)
          waitFor(coll("user_perf").update.one($id("bob"), $set("ranks.xiangqi.s" -> 999)))
          intercept[IllegalArgumentException](RankedOpeningMigration.run(db, true))
          assertEquals(get("game5", "one00001"), first)
          waitFor(coll("user_perf").update.one($id("bob"), $set("ranks.xiangqi" -> perfs.black)))
          RankedOpeningMigration.run(db, true)
          for id <- List("zero0001", "one00001") do
            val doc = get("game5", id)
            val g = gameHandler.readTry(doc).get
            assert(g.aborted && g.winner.isEmpty && g.ranked)
            assert(!doc.contains("wid") && !doc.contains("w"))
            assert(g.players.forall(_.rank.exists(s => s.diff.isEmpty && s.after.isEmpty)))
          assertEquals(get("game5", "one00001").child("xg"), first.child("xg"))
          assertEquals(get("game5", "active01"), active)
          forfeits.foreach((id, doc) => assertEquals(get("game5", id), doc))
          assertEquals(get("game5", "abort001"), aborted)
          assertEquals(get("game5", "casual01"), casual)
          assertEquals(get("game5", "two00001").child("xg"), second.child("xg"))
          for color <- chess.Color.all do
            val user = users(color).value
            val account = get("user_perf", user)
            val expected = policy.applyResult(
              policy.initial,
              // Black was one rank below Red when the second game began.
              RankDiff(if color.white then -15 else 15),
              !color.white,
              false,
              now.plusSeconds(3 * 86400L),
              GameId("two00001")
            )
            assertEquals(
              account.child("ranks").flatMap(_.child("xiangqi")).map(rankPerfHandler.readTry(_).get),
              Some(expected)
            )
            assertEquals(
              account.child("rankHistory").flatMap(_.child("xiangqi")),
              Some($doc("2026-12-04" -> expected.score.value))
            )
            assertEquals(account.int("puzzle"), Some(42))
            assertEquals(
              get("user4", user).child("count"),
              Some($doc("game" -> 2, "rated" -> 1, "win" -> 1, "loss" -> 1))
            )
          assertEquals(
            get("crosstable2", "alice/bob").getAsOpt[List[String]]("r"),
            Some(List("two00001-", "casual01"))
          )
          assertEquals(get("matchup", "alice/bob").int("s1"), Some(10))
          val before = get("user_perf", "alice")
          RankedOpeningMigration.run(db, true)
          assertEquals(get("user_perf", "alice"), before)
        finally
          require(db.name.startsWith("opening_test_"))
          waitFor(db.drop())
          waitFor(driver.close())
