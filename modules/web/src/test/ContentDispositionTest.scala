package lila.web

class ContentDispositionTest extends munit.FunSuite:
  test("ordinary files retain their names for downloads and previews"):
    assertEquals(ContentDisposition("game-12.pgn", false), "attachment; filename=game-12.pgn")
    assertEquals(ContentDisposition("board_2.webp", true), "inline; filename=board_2.webp")

  test("control characters and path separators do not survive in filenames"):
    assertEquals(
      ContentDisposition("one\u0019/two\\thr\ree\n.pgn", false),
      "attachment; filename=one_two_three.pgn"
    )
    assertEquals(ContentDisposition("\r\n", false), "attachment; filename=download")

  test("Unicode and punctuation round trip as a single extended filename"):
    val name = "象棋 \"A\"; 50%+*.pgn"
    val header = ContentDisposition(name, false)
    assert(header.startsWith("attachment; filename="))
    assert(header.forall(c => c >= ' ' && c <= '~'))
    val parts = header.split("; filename\\*=UTF-8''")
    assertEquals(parts.length, 2)
    assertEquals(parts(0).count(_ == ';'), 1)
    assertEquals(parts(1), "%E8%B1%A1%E6%A3%8B%20%22A%22%3B%2050%25%2B%2A.pgn")
