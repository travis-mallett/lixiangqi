package lila.gameSearch

import java.time.{ Instant, LocalDate }
import scala.concurrent.Await
import chess.Status
import reactivemongo.api.AsyncDriver

import lila.db.ByteArray
import lila.db.dsl.{ *, given }
import lila.game.BinaryFormat

class NativeGameQueryTest extends munit.FunSuite:
  test("empty or sort-only forms do not search the full game collection"):
    assertEquals(SearchData().nonEmptyQuery, None)
    assertEquals(SearchData(sort = Some(SearchSort(Fields.turns, "asc"))).nonEmptyQuery, None)

  sys.env
    .get("LIXIANGQI_ANALYSIS_TEST_URI")
    .foreach: uri =>
      test("player, color, rank, clock, duration and date filters select completed native games"):
        given Executor = scala.concurrent.ExecutionContext.global
        val driver = new AsyncDriver()
        def await[A](future: Fu[A]): A = Await.result(future, 30.seconds)
        val db = await(
          await(driver.connect(uri))
            .database("game_search_test_" + java.util.UUID.randomUUID.toString.replace("-", ""))
        )
        val games = db.collection[Coll]("game5")
        val start = Instant.parse("2026-12-04T23:59:50Z")
        def record(id: String, users: List[String], status: Status) =
          $doc(
            "_id" -> id,
            "us" -> users,
            "s" -> status.id,
            "t" -> 13,
            "ca" -> start,
            "ua" -> start.plusSeconds(45)
          )
        val alice = UserStr("Alice")
        val bob = UserStr("Bob")
        val players = SearchPlayer(a = Some(alice), b = Some(bob))
        val search = SearchData(players)
        def count(query: SearchData) = await(games.countSel(NativeGameQuery.selector(query)))
        try
          val clock =
            ByteArray(Array(BinaryFormat.clock.writeClockLimit(30), 0.toByte) ++ Array.fill[Byte](6)(0))
          await(
            games.insert.one(
              record("ranked", List("alice", "bob"), Status.Mate) ++ $doc(
                "c" -> clock,
                "rt" -> "xiangqi",
                "w" -> true,
                "wid" -> "alice"
              )
            )
          )
          await(games.insert.one(record("casual", List("bob", "alice"), Status.Draw)))
          await(games.insert.one(record("live", List("alice", "bob"), Status.Started)))
          await(
            games.insert.one(
              record("ai", List("alice"), Status.Resign) ++
                $doc("w" -> false, "p1" -> $doc("ai" -> 3), "an" -> true, "so" -> lila.core.game.Source.Ai.id)
            )
          )
          assertEquals(count(search), 2)
          assertEquals(
            count(
              search.copy(players = players.copy(white = Some(alice), loser = Some(bob)), mode = Some(1))
            ),
            1
          )
          assertEquals(count(search.copy(players = players.copy(black = Some(alice)), mode = Some(0))), 1)
          assertEquals(count(search.copy(clockInit = Some(30), clockInc = Some(0))), 1)
          assertEquals(count(search.copy(clockInit = Some(45))), 0)
          assertEquals(count(search.copy(clockInc = Some(1))), 0)
          assertEquals(count(search.copy(durationMin = Some(45), durationMax = Some(45))), 2)
          assertEquals(count(search.copy(durationMax = Some(44))), 0)
          val day = LocalDate.of(2026, 12, 4)
          assertEquals(count(search.copy(dateMin = Some(day), dateMax = Some(day))), 2)
          assertEquals(count(search.copy(dateMax = Some(day.minusDays(1)))), 0)
          val lostToAi = SearchData(
            players = SearchPlayer(a = Some(alice), loser = Some(alice)),
            winnerColor = Some(2),
            source = Some(lila.core.game.Source.Ai.id),
            turnsMin = Some(13),
            turnsMax = Some(13),
            hasAi = Some(1),
            aiLevelMin = Some(3),
            aiLevelMax = Some(3),
            analysed = Some(true),
            status = Some(Status.Resign.id)
          )
          assertEquals(count(lostToAi), 1)
          assertEquals(count(lostToAi.copy(hasAi = Some(0))), 0)
          assertEquals(count(lostToAi.copy(turnsMin = Some(14))), 0)
        finally
          await(db.drop())
          await(driver.close())
