package lila.puzzle

import java.time.Instant

class PuzzleRatingReplayTest extends munit.FunSuite:
  test("zero floor and 300 initial Elo are puzzle-specific"):
    val start = lila.rating.Perf.defaultPuzzle
    assertEquals(start.intRating.value, 300)
    assertEquals(lila.rating.UserPerfs.defaultManaged(UserId("student")).puzzle, start)
    assertEquals(lila.rating.Perf.defaultFor(PerfKey.puzzle), start)
    assertEquals(lila.rating.Perf.default.intRating.value, 1500)
    assertEquals(lila.rating.Glicko.minRating.value, 400)
    for
      rating <- List(0d, 1d, 50d, 300d, 1500d)
      win <- List(false, true)
    do
      val player = start.copy(glicko = start.glicko.copy(rating = rating))
      val next = PuzzleFinisher.computePlayerPerf(
        player,
        start.glicko.copy(rating = 20d),
        0,
        PuzzleAngle.mix,
        PuzzleWin(win),
        Instant.EPOCH,
        "test1"
      )
      assert(next.glicko.rating >= 0)
      assert(if win then next.glicko.rating >= rating else next.glicko.rating <= rating)
