package controllers

class PuzzleFetchCostTest extends munit.FunSuite:
  test("small puzzle ID lookups cost at least one credit"):
    val sizes = List(0, 1, 9, 10, 11, 19, 20, 50)
    assertEquals(sizes.map(Puzzle.manyCost), List(1, 1, 1, 1, 1, 1, 2, 5))
