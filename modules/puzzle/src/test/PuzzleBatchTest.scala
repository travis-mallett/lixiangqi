package lila.puzzle

final class PuzzleBatchTest extends munit.FunSuite:
  private val black = PuzzleFixture.puzzle
  private val red = black.copy(
    id = PuzzleId("67890"),
    fen = black.fenAfterInitialMove,
    line = NonEmptyList.fromListUnsafe(black.line.tail)
  )
  private val candidates =
    Vector(black, red, black.copy(id = PuzzleId("abcde")), red.copy(id = PuzzleId("fghij")))

  test("choose the solver's side after the first move before limiting the result"):
    assertEquals(PuzzleBatch.select(candidates.iterator, 2, Some(Color.white)), Vector(red, candidates(3)))
    assertEquals(PuzzleBatch.select(candidates.iterator, 2, Some(Color.black)), Vector(black, candidates(2)))
    assertEquals(PuzzleBatch.select(candidates.iterator, 2, None), candidates.take(2))

  test("an exhausted side never falls back to the other side"):
    assertEquals(PuzzleBatch.select(Iterator(black), 2, Some(Color.white)), Vector.empty[Puzzle])
    assertEquals(PuzzleBatch.select(candidates.iterator, 0, None), Vector.empty[Puzzle])
    assertEquals(PuzzleBatch.sampleSize(50, None), 50)
    assertEquals(PuzzleBatch.sampleSize(50, Some(Color.black)), 150)
