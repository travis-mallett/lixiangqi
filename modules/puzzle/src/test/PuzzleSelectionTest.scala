package lila.puzzle

class PuzzleSelectionTest extends munit.FunSuite:
  test("next and batch keep their own defaults, including zero for submissions"):
    for count <- List(1, 15, 0) do
      assertEquals(
        PuzzleSelection.parse("mix", None, None, None, count),
        Right(PuzzleSelection(PuzzleAngle.mix, PuzzleSettings.default, count))
      )

  test("accept Xiangqi sides, the existing white spelling and batch boundaries"):
    for
      (name, expected) <- List("red" -> Color.white, "white" -> Color.white, "black" -> Color.black)
      n <- List(0, 1, 50)
    do
      val result = PuzzleSelection.parse("doubleCannons", Some("harder"), Some(name), Some(n.toString), 15)
      assertEquals(result.map(_.settings), Right(PuzzleSettings(PuzzleDifficulty.Harder, Some(expected))))
      assertEquals(result.map(_.count), Right(n))

  test("invalid fields are identified without echoing arbitrary input"):
    assertEquals(PuzzleSelection.parse("bad", None, None, None, 1), Left("Unknown puzzle angle"))
    assertEquals(PuzzleSelection.parse("mix", Some("bad"), None, None, 1), Left("Unknown puzzle difficulty"))
    assertEquals(PuzzleSelection.parse("mix", None, Some("bad"), None, 1), Left("Unknown puzzle color"))
    for invalid <- List("-1", "51", "1.5", "foo", "2147483648") do
      assertEquals(
        PuzzleSelection.parse("mix", None, None, Some(invalid), 15),
        Left("nb must be an integer from 0 to 50")
      )
