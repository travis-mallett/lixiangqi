package lila.round

import lila.game.Crosstable

class FarmBoostDetectionTest extends munit.FunSuite:
  test("a concurrent crosstable update cannot make a game its own previous result"):
    val current = GameId("current1")
    val old = GameId("earlier1")
    val previous = GameId("earlier2")
    val recent = GameId("earlier3")
    def history(ids: GameId*) =
      val results = ids.toList.map(id => Crosstable.Result(id, None))
      FarmBoostDetection.previousGameIds(results, current)
    assertEquals(history(current), Nil)
    assertEquals(history(old, previous, recent), List(recent, previous))
    assertEquals(history(old, previous, recent, current), List(recent, previous))
    assertEquals(history(previous, current, recent, current), List(recent, previous))
