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

  test("a side is scoped to a request and a session keeps the requested theme and difficulty"):
    import chess.IntRating
    val angle = PuzzleAngle.find("doubleCannons").get
    val rating = IntRating(1500)
    val settings = PuzzleSettings(PuzzleDifficulty.Harder, Some(Color.black))
    val session = PuzzleSession(settings, PuzzlePath.Id("doubleCannons|top|first"), 1, rating)
    assertEquals(session.renewal(angle, Some(Color.black), None, rating), None)
    assertEquals(
      session.renewal(angle, None, None, rating).map(_._2),
      Some(PuzzleSettings(PuzzleDifficulty.Harder, None))
    )
    assertEquals(
      session.renewal(PuzzleAngle.mix, Some(Color.white), Some(PuzzleDifficulty.Easier), rating).map(_._2),
      Some(PuzzleSettings(PuzzleDifficulty.Easier, Some(Color.white)))
    )
    assertEquals(session.renewal(angle, Some(Color.black), None, IntRating(1700)), Some("flush" -> settings))
    val switched = session.switchTo(PuzzlePath.Id("doubleCannons|good|second"))
    assertEquals(switched.settings, settings)
    assertEquals(switched.path.angle, angle)
    assertEquals(switched.renewal(angle, Some(Color.black), None, IntRating(1700)), None)

  private val black = PuzzleFixture.puzzle
  private val red = black.copy(
    id = PuzzleId("67890"),
    fen = black.fenAfterInitialMove,
    line = NonEmptyList.fromListUnsafe(black.line.tail)
  )

  test("the signed-in selector never serves the opposite side, even in a played or exhausted pool"):
    import PuzzleSelector.*
    for
      (puzzle, side) <- List(black -> Color.black, red -> Color.white)
      played <- List(false, true)
    do
      val wrong = candidate(puzzle, Some(!side), played)
      assertEquals(wrong.action(PuzzleTier.top, 0), Action.Skip)
      assertEquals(wrong.action(PuzzleTier.top, 10), Action.Switch("wrongColor", PuzzleTier.good, 15))
      assertEquals(wrong.action(PuzzleTier.all, 10), Action.Exhausted)
      assertEquals(candidate(puzzle, Some(side), played).action(PuzzleTier.all, 10), Action.Serve(puzzle))
      assertEquals(candidate(puzzle, None, played).action(PuzzleTier.all, 10), Action.Serve(puzzle))
      assertEquals(
        candidate(puzzle.copy(retired = true), Some(side), played).action(PuzzleTier.all, 10),
        Action.Exhausted
      )
    assertEquals(candidate(black, None, true).action(PuzzleTier.top, 0), Action.Skip)
    assertEquals(NextPuzzleResult.PathEnded.action(PuzzleTier.good, 10), Action.Exhausted)

  test("a lower tier can provide the requested side after two more wrong-side candidates"):
    import PuzzleSelector.*
    val side = Some(Color.white)
    val wrong = candidate(black, side, played = false)
    val found = candidate(red, side, played = false)
    val limit = wrong.action(PuzzleTier.top, 10) match
      case Action.Switch("wrongColor", PuzzleTier.good, limit) => limit
      case other => fail(s"Expected a color fallback, got $other")
    assertEquals(wrong.action(PuzzleTier.good, 11, limit), Action.Skip)
    assertEquals(wrong.action(PuzzleTier.good, 12, limit), Action.Skip)
    assertEquals(found.action(PuzzleTier.good, 13, limit), Action.Serve(red))

  test("only a color descent grants five further checks per tier, including the last candidate"):
    import PuzzleSelector.*
    val wrong = candidate(black, Some(Color.white), played = true)
    val found = candidate(red, Some(Color.white), played = false)
    assertEquals(
      NextPuzzleResult.PathEnded.action(PuzzleTier.good, 11, 15),
      Action.Switch("ended", PuzzleTier.good, 15)
    )
    assertEquals(NextPuzzleResult.PuzzleMissing(black.id).action(PuzzleTier.good, 12, 15), Action.Skip)
    assertEquals(wrong.action(PuzzleTier.good, 14, 15), Action.Skip)
    assertEquals(found.action(PuzzleTier.good, 15, 15), Action.Serve(red))
    assertEquals(wrong.action(PuzzleTier.good, 15, 15), Action.Switch("wrongColor", PuzzleTier.all, 20))
    assertEquals(wrong.action(PuzzleTier.all, 19, 20), Action.Skip)
    assertEquals(found.action(PuzzleTier.all, 20, 20), Action.Serve(red))
    assertEquals(wrong.action(PuzzleTier.all, 20, 20), Action.Exhausted)
    assertEquals(wrong.action(PuzzleTier.good, 20, 20), Action.Exhausted)
    assertEquals(NextPuzzleResult.PathMissing.action(PuzzleTier.all, 20, 20), Action.Exhausted)
