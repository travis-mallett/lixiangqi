package lila.app.mashup

import scala.concurrent.Await
import reactivemongo.api.AsyncDriver
import reactivemongo.api.bson.*
import lila.db.dsl.{ *, given }
import lila.threeKingdoms.*
import lila.threeKingdoms.BSONHandlers.given
import lila.user.VariantStatsApi
import lila.xiangqi.GameVariant

class VariantProductMigrationTest extends munit.FunSuite:
  override val munitTimeout = scala.concurrent.duration.Duration(120, "seconds")
  if sys.env.contains("LIXIANGQI_VARIANT_STATS_TEST_URI") then
    test("preview preserves originals, apply replays casual results, and reruns are inert"):
      given Executor = scala.concurrent.ExecutionContext.global
      def waitFor[A](f: Fu[A]): A = Await.result(f, 60.seconds)
      val driver = new AsyncDriver()
      val name = "variant_migration_test_" + java.util.UUID.randomUUID().toString.replace("-", "")
      val connection = waitFor(driver.connect(sys.env("LIXIANGQI_VARIANT_STATS_TEST_URI")))
      val db = waitFor(connection.database(name))
      def coll(name: String): Coll = db.collection(name)
      def get(name: String, id: String) = waitFor(coll(name).byId[Bdoc](id)).get
      try
        val repo = new lila.user.UserRepo(coll("user4"))
        val ids = Vector("alice", "bob", "carol").map: name =>
          waitFor(repo.create(UserName(name), None, EmailAddress(s"$name@example.org"), false, false)).get.id
        val now = java.time.Instant.parse("2026-11-01T00:00:00Z")
        val initial = KingdomGame(
          GameId("migrate1"),
          ids.map(id => Seat(Some(id), None)),
          Position.initial,
          Position.initial,
          ClockState.start(ClockConfig(), now.toEpochMilli),
          now,
          now
        )
        val moved = (1 to 2).foldLeft(initial): (g, step) =>
          g.move(
            ids(g.position.turn.ordinal),
            Rules.legalMoves(g.position).head.key,
            now.toEpochMilli + step * 1000
          ).toOption
            .get
        // Reproduce the old result before the first-move rule.
        val finished = moved
          .copy(assisted = true)
          .resign(ids(0), now.toEpochMilli + 3000)
          .toOption
          .get
          .resign(ids(1), now.toEpochMilli + 4000)
          .toOption
          .get
          .copy(assisted = false)
        val original = summon[BSONDocumentWriter[KingdomGame]].writeTry(finished).get ++ $doc("rated" -> true)
        val manchu = GameVariant.Manchu.initialGame(None, GameVariant.Manchu.defaultRuleset).toOption.get
        val move =
          lila.xiangqi.XiangqiRules.move(manchu, lila.xiangqi.Xiangqi.Uci.unsafe("b1c3")).toOption.get
        val duel = lila.core.game
          .newGame(
            manchu.applyMove(move).toOption.get,
            chess.ByColor(
              lila.core.game.Player(
                lila.core.id.GamePlayerId("red1"),
                chess.White,
                None,
                Some(true),
                userId = Some(ids(0))
              ),
              lila.core.game.Player(
                lila.core.id.GamePlayerId("blk1"),
                chess.Black,
                None,
                Some(false),
                userId = Some(ids(1))
              )
            ),
            chess.Rated.No,
            lila.core.game.Source.Pool,
            None
          )
          .sloppy
          .copy(id = GameId("manchu01"), status = chess.Status.Resign)
        val legacyDuel =
          // GameRepo.finish writes winner color separately from the initial game document.
          lila.game.BSONHandlers.gameHandler.writeTry(duel).get ++ $doc(
            "ra" -> true,
            "rt" -> "manchu",
            "w" -> true,
            "wid" -> ids.head
          )
        waitFor(coll("game5").insert.one(legacyDuel))
        waitFor(coll("three_kingdoms_game").insert.one(original))
        val active =
          summon[BSONDocumentWriter[KingdomGame]].writeTry(initial.copy(id = GameId("ongoing1"))).get
        waitFor(coll("three_kingdoms_game").insert.one(active))
        waitFor(coll("pref").insert.one($id(ids.head) ++ $doc("appearance" -> $doc("pack" -> "wudang"))))
        waitFor(
          coll("user_perf").insert.one(
            $id(ids.head) ++ $doc(
              "ranks" -> $doc(
                "xiangqi" -> $doc("s" -> 42),
                "threeKingdoms" -> $doc("s" -> 9876),
                "threeKingdomsCorrespondence" -> $doc("s" -> 9999)
              )
            )
          )
        )
        // Preview must inspect real stored cards rather than a nonexistent top-level boards field.
        waitFor(
          coll("msg_msg").insert.one(
            $id("unsupported") ++ $doc(
              "card" -> $doc(
                "boards" -> List($doc("frames" -> List($doc("fen" -> PositionCodec.write(Position.initial)))))
              )
            )
          )
        )
        intercept[IllegalArgumentException](VariantProductMigration.run(db, false))
        assertEquals(get("three_kingdoms_game", "migrate1"), original)
        waitFor(coll("msg_msg").delete.one($id("unsupported")))
        VariantProductMigration.run(db, false)
        assertEquals(get("three_kingdoms_game", "migrate1"), original)
        assertEquals(waitFor(coll("variant_stats").countSel($empty)), 0)
        VariantProductMigration.run(db, true)
        val expected = VariantStatsApi.settle(finished.variantResult, ids.toList, Map.empty, ids.toSet)
        expected.foreach: row =>
          assertEquals(
            VariantStatsApi.readStats(get("variant_stats", VariantStatsApi.key(row.userId, row.variant))),
            row
          )
        assertEquals(waitFor(coll("variant_result").countSel($empty)), 2)
        val duelStats = ids
          .take(2)
          .map(id =>
            VariantStatsApi.readStats(get("variant_stats", VariantStatsApi.key(id, GameVariant.Manchu)))
          )
        assert(duelStats.forall(s => s.estimate.games == 1 && s.human == 1))
        assert(duelStats.head.estimate.mean > 1500 && duelStats.last.estimate.mean < 1500)
        assert(!get("game5", "manchu01").contains("rt"))
        assertEquals(
          get("user_perf", ids.head.value).getAsOpt[Bdoc]("ranks"),
          Some($doc("xiangqi" -> $doc("s" -> 42)))
        )
        assert(!get("three_kingdoms_game", "migrate1").contains("rated"))
        assertEquals(get("three_kingdoms_game", "ongoing1").getAsOpt[Boolean]("settled"), Some(false))
        val appearance = get("pref", ids.head.value).getAsOpt[Bdoc]("appearance").get
        assertEquals(appearance, $doc("pack" -> "wudang"))
        VariantProductMigration.run(db, true)
        assertEquals(waitFor(coll("variant_result").countSel($empty)), 2)
        expected.foreach: row =>
          assertEquals(
            VariantStatsApi.readStats(get("variant_stats", VariantStatsApi.key(row.userId, row.variant))),
            row
          )
        ids
          .take(2)
          .zip(List("win", "loss"))
          .foreach: (user, outcome) =>
            waitFor(coll("user4").update.one($id(user), $set("count.game" -> 1, s"count.$outcome" -> 1)))
        // Carol played Alice later. Removing Alice's first result must also change Carol's estimate.
        val first = VariantStatsApi.readResult(get("variant_result", "manchu/manchu01"))
        val later = first.copy(
          id = GameId("manchu02"),
          at = first.at.plusSeconds(60),
          participants = first.participants.updated(1, first.participants(1).copy(userId = Some(ids.last)))
        )
        val opponents = later.users
        waitFor(
          coll("variant_result").insert.one(
            VariantStatsApi.writeResult(later) ++
              $doc("eligible" -> true, "humans" -> opponents)
          )
        )
        val prior =
          VariantStatsApi.settle(later, opponents, duelStats.map(s => s.userId -> s).toMap, ids.toSet)
        prior.foreach: row =>
          waitFor(
            coll("variant_stats").update.one(
              $id(VariantStatsApi.key(row.userId, row.variant)),
              VariantStatsApi.writeStats(row),
              upsert = true
            )
          )
        RankedOpeningMigration.run(db, false)
        assertEquals(waitFor(coll("variant_result").countSel($empty)), 3)
        RankedOpeningMigration.run(db, true)
        assertEquals(waitFor(coll("variant_result").countSel($empty)), 1)
        assertEquals(get("game5", "manchu01").int("s"), Some(chess.Status.Aborted.id))
        assertEquals(get("three_kingdoms_game", "migrate1").getAsOpt[Boolean]("aborted"), Some(true))
        val corrected = VariantStatsApi.settle(later, opponents, Map.empty, ids.toSet)
        assertNotEquals(prior.last.estimate, corrected.last.estimate)
        corrected.foreach: row =>
          assertEquals(
            VariantStatsApi.readStats(get("variant_stats", VariantStatsApi.key(row.userId, row.variant))),
            row
          )
        expected.foreach: row =>
          val stats =
            VariantStatsApi.readStats(get("variant_stats", VariantStatsApi.key(row.userId, row.variant)))
          assertEquals(stats.human, 0)
          assertEquals(stats.estimate.games, 0)
      finally
        require(db.name.startsWith("variant_migration_test_"))
        waitFor(db.drop())
        waitFor(driver.close())
