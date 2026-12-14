package lila.puzzle

import java.time.Instant
import play.api.libs.json.Json
import lila.db.dsl.*

class PuzzleHistoryTest extends munit.FunSuite:
  private val id = PuzzleRound.Id(UserId("player"), PuzzleId("abcde"))
  private val date = Instant.parse("2026-06-16T21:00:00Z")
  private val round = PuzzleRound(id, PuzzleWin(false), None, date)

  test("mobile replay snapshots expose the period, theme and remaining IDs in order"):
    import JsonView.given
    val queue =
      PuzzleReplay(scalalib.model.Days(30), PuzzleTheme.mix.key, 2, Vector(id.puzzleId, PuzzleId("defgh")))
    val json = Json.toJson(queue)
    assertEquals((json \ "days").as[Int], 30)
    assertEquals((json \ "theme").as[String], "mix")
    assertEquals((json \ "remaining").as[List[String]], List("abcde", "defgh"))
    assertEquals((Json.toJson(queue.step) \ "remaining").as[List[String]], List("defgh"))

  test("history counts only the solver's moves across published branches"):
    assertEquals(
      Puzzle.Playback.shortestMoves(Vector(Vector("a", "b", "c", "d", "e"), Vector("a", "b", "c", "d"))),
      Some(2)
    )
    assertEquals(Puzzle.Playback.shortestMoves(Vector(Vector("a", "b", "c"))), Some(2))
    assertEquals(Puzzle.Playback.shortestMoves(Vector.empty), None)

  test("the first attempt survives puzzle replays and a BSON round trip"):
    val details = PuzzleRound.FirstAttempt(false, 1800, -5, Some(6), Some(3), Some(43120))
    val recorded = round.copy(first = Some(details)).updateWithWin(PuzzleWin(true))
    val stored = BsonHandlers.roundHandler.write(recorded)
    val restored = BsonHandlers.roundHandler.readOpt(stored).get
    assertEquals(restored.first, Some(details))
    val answer = PuzzleActivity.historyEntry(restored, None).get
    assertEquals((answer \ "date").as[Long], date.toEpochMilli)
    assertEquals((answer \ "win").as[Boolean], false)
    assertEquals((answer \ "rating").as[Int], 1800)
    assertEquals((answer \ "shortest").as[Int], 6)
    assertEquals((answer \ "moves").as[Int], 3)
    assertEquals((answer \ "elapsedMillis").as[Int], 43120)
    assertEquals((answer \ "ratingDiff").as[Int], -5)

  test("older rounds use published data and leave unrecorded metrics empty"):
    val stored = BsonHandlers.roundHandler.write(round)
    val old = BsonHandlers.roundHandler.readOpt(stored).get
    val puzzle = $doc(
      "glicko" -> $doc("r" -> 1500d, "d" -> 60d, "v" -> 0.06d),
      "playback" -> $doc("solutions" -> List(List("a", "b", "c")))
    )
    val answer = PuzzleActivity.historyEntry(old, Some(puzzle)).get
    assertEquals((answer \ "rating").as[Int], 1500)
    assertEquals((answer \ "shortest").as[Int], 2)
    List("moves", "elapsedMillis", "ratingDiff").foreach: key =>
      assertEquals((answer \ key).asOpt[Int], None)
    val fixed = old.updateWithWin(PuzzleWin(true))
    assertEquals((PuzzleActivity.historyEntry(fixed, Some(puzzle)).get \ "win").as[Boolean], false)

  test("successful first answers stay successful after another solve or a failed replay"):
    val details = PuzzleRound.FirstAttempt(true, 1900, 7, Some(6), Some(8), Some(14000))
    val solved = round.copy(win = PuzzleWin(true), first = Some(details))
    List(true, false).foreach: outcome =>
      val replay = solved.updateWithWin(PuzzleWin(outcome))
      val answer = PuzzleActivity.historyEntry(replay, None).get
      assertEquals((answer \ "win").as[Boolean], true)
      assertEquals((answer \ "moves").as[Int], 8)
      assertEquals((answer \ "ratingDiff").as[Int], 7)

  test("web and batch submissions accept optional metrics without changing old clients"):
    val data = Map("win" -> "true", "rated" -> "true", "moves" -> "8", "elapsedMillis" -> "1900")
    assertEquals(PuzzleForm.round.bind(data).get.moves, Some(8))
    assert(PuzzleForm.round.bind(data.updated("moves", "-1")).hasErrors)
    val base = Json.obj("id" -> "abcde", "win" -> true, "rated" -> true)
    import PuzzleForm.batch.{ Solution, given }
    assertEquals(base.as[Solution].elapsedMillis, None)
    assertEquals((base ++ Json.obj("moves" -> 8, "elapsedMillis" -> 1900)).as[Solution].moves, Some(8))
    assert((base ++ Json.obj("elapsedMillis" -> -1)).validate[Solution].isError)
