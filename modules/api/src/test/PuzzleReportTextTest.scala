package lila.irc

class PuzzleReportTextTest extends munit.FunSuite:
  test("keep notation and punctuation in a single literal message"):
    assertEquals(PuzzleReportText(" 車九平八\r\nH8+7 [line] @reader "), "` 車九平八 H8+7 [line] @reader `")

  test("line separators and embedded delimiters do not end the report"):
    val separator = 0x2028.toChar
    assertEquals(PuzzleReportText(s"`move`$separator**text**\tend"), "` 'move' **text** end `")
