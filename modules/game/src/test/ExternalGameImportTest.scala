package lila.game

import chess.Status
import chess.format.pgn.PgnStr
import lila.xiangqi.{ Xiangqi, XiangqiNotation }

class ExternalGameImportTest extends munit.FunSuite:
  private def game(text: String) =
    val tree = XiangqiNotation.importTree(Xiangqi.NotationImport(notation = text)).fold(fail(_), identity)
    importer.Importer.importedGame(tree, PgnStr(text), None).sloppy

  test("an external score can end before the diagram becomes terminal"):
    for result <- List("1-0", "0-1", "1/2-1/2", "*") do
      val g = game(s"""[White "A"] [Black "B"] [Result "$result"] 1. Che3 Nhg8""")
      assertEquals(g.recordedResult.key, result)
      assertEquals(PgnDump.result(g), result)
      assert(g.status != Status.Mate)
      assertEquals(g.xiangqi.moves.map(_.value), Vector("h3e3", "h10g8"))

  test("the stored original record supplies replay metadata even outside PGN syntax"):
    val g = game("FORMAT WXF\nGAME\nEVENT Cup;;;\nRED Alice;;;\nSTART{1. C2.5 H8+7}END")
    val tags = PgnDump.importedTags(g).get
    assertEquals(tags(_.Event), Some("Cup"))
    assertEquals(tags("red"), Some("Alice"))
