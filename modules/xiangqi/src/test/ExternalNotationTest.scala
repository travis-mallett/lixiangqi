package lila.xiangqi

import Xiangqi.*
import XiangqiJson.given
import play.api.libs.json.Json

class ExternalNotationTest extends munit.FunSuite:
  private def parse(text: String) = XiangqiNotation.importTree(NotationImport(notation = text))
  private def read(text: String) = parse(text).fold(fail(_), identity)
  private def moves(text: String) = read(text).mainline.moves.map(_.value)
  private val external = "rheakaehr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RHEAKAEHR"

  test("Tiantian QQ Chess exports use a two-field FEN and lowercase zero-based coordinates"):
    val short = startFen.takeWhile(_ != ' ') + " w"
    val pgn = s"""[Game "Chinese Chess"] [Site "h5login.qqchess.qq.com"]
[Red "甲"] [Black "乙"] [Result "1-0"] [FEN "$short"]
1. h2e2 h9g7 2. h0g2 i9h9 1-0"""
    assertEquals(moves(pgn), Vector("h3e3", "h10g8", "h1g3", "i10h10"))
    assertEquals(XiangqiNotation.splitDocuments(pgn + "\n" + pgn, 2), Right(Vector(pgn, pgn)))

  test("DhtmlXQ reuses the native parser for setup, variations, comments and illegal moves"):
    val text = """[DhtmlXQ]
[DhtmlXQ_binit]8979695949392919097717866646260600102030405060708012720323436383[/DhtmlXQ_binit]
[DhtmlXQ_movelist]796770621927[/DhtmlXQ_movelist]
[DhtmlXQ_move_0_2_1]03041927[/DhtmlXQ_move_0_2_1]
[DhtmlXQ_move_1_3_2]0605[/DhtmlXQ_move_1_3_2]
[DhtmlXQ_comment2_3]注解[/DhtmlXQ_comment2_3]
[DhtmlXQ_result]红胜[/DhtmlXQ_result]
[/DhtmlXQ]"""
    val tree = read(text)
    assertEquals(tree.initialFen, startFen)
    assertEquals(tree.mainline.moves.map(_.value), Vector("h1g3", "h10g8", "b1c3"))
    val alternative = tree.children.head.children(1).children(1)
    assertEquals(alternative.move.value, "a4a5")
    assertEquals(alternative.annotations.comments.head.text, "注解")
    assertEquals(tree.headers("result"), "1-0")
    assertEquals(XiangqiNotation.splitDocuments(text, 1), Right(Vector(text)))
    List("0604", "060", "0699").foreach(bad => assert(parse(text.replace("0605", bad)).isLeft))
    assert(parse(text.replace("move_1_3_2", "move_2_3_2")).isLeft)
    assert(parse(text.replace("8979", "8989")).isLeft)

  test("analysis JSON accepts a notation-only request and still requires movetext"):
    val request = Json.obj("notation" -> "1. Che3 Nhg8").as[NotationImport]
    assertEquals(request.initialFen, startFen)
    assertEquals(
      XiangqiNotation.importTree(request).map(_.mainline.moves.map(_.value)),
      Right(Vector("h3e3", "h10g8"))
    )
    assert(Json.obj().validate[NotationImport].isError)

  test("a native replay uses one-based coordinates even when two rooks could move"):
    val fen = "4k4/9/9/9/4P4/R8/R8/9/9/4K4 w - - 0 1"
    assert(parse(s"""[FEN "$fen"] a4b4""").isLeft)
    assertEquals(moves(s"""[FEN "$fen"] [Ruleset "tiantian-v1"] a4b4"""), Vector("a4b4"))
    assertEquals(moves(s"""[FEN "$fen"] [Format "ICCS"] A4-B4"""), Vector("a5b5"))

  test("ElephantChess algebraic export with origin files, nested lines and a zero fullmove counter"):
    val tree = read(s"""[White "Red player"] [WhiteElo "1680"] [Variant "Xiangqi"]
[FEN "$external w - - 0 0"]
1. Che3 {炮二平五, C2=5} (1. Cbe3 Nbc8 (1... Nhg8)) Nhg8 2. Nhg3 Rih10""")
    assertEquals(tree.headers("red"), "Red player")
    assertEquals(tree.headers("redelo"), "1680")
    assertEquals(tree.initialFen, startFen)
    assertEquals(tree.headers("fen"), startFen)
    assertEquals(tree.mainline.moves.map(_.value), Vector("h3e3", "h10g8", "h1g3", "i10h10"))
    assertEquals(tree.children.head.annotations.comments.head.text, "炮二平五, C2=5")
    assertEquals(tree.children(1).children.map(_.move.value), Vector("b10c8", "h10g8"))
    assertEquals(read(XiangqiNotation.exportTree(tree)).children, tree.children)

  test("PGN-0, PGN-1, ICCS and UCI/UCCI records reach identical positions"):
    val expected = read("b3e3 b10c8 b1c3 a10b10 a1b1 c7c6").mainline
    List(
      "1. Cbe2 Hc7 2. Hc2 Rb9 3. Rb0 c5",
      "1. Cbe3 Nc8 2. Nc3 Rb10 3. Rb1 Pc6",
      """[Format "ICCS"] 1.B2-E2 B9-C7 2.B0-C2 A9-B9 3.A0-B0 C6-C5""",
      "b2e2 b9c7 b0c2 a9b9 a0b0 c6c5",
      "position startpos moves b2e2 b9c7 b0c2 a9b9 a0b0 c6c5"
    ).foreach(text => assertEquals(read(text).mainline, expected))

  test("one rank convention must fit the entire tree and unresolved alternatives fail"):
    assertEquals(moves("Cb4 Hc7"), Vector("b3b5", "b10c8"))
    assertEquals(moves("Cb4 Hc8"), Vector("b3b4", "b10c8"))
    assertEquals(moves("""[Format "PGN-0"] Cb4"""), Vector("b3b5"))
    assertEquals(moves("""[Format "PGN-1"] Cb4"""), Vector("b3b4"))
    List("Cb4", "Ce3", "Cbe2 Hc8", "Cbe2 (Che3)", "b2e2 b10c8", "Cxbe3", "Cxe3", "b2e2 garbage").foreach:
      text => assert(parse(text).isLeft, text)

  test("Xiangqi.com commas, WXF aliases, fullwidth punctuation, and compact Chinese scores"):
    val expected = Vector("h3e3", "h10g8", "h1g3", "i10h10")
    List(
      """[Game "Chinese Chess"] 1. C2=5, H8+7 2. H2+3,R9=8 *""",
      "1.C2.5，N8+7 2.N2+3 r9.8",
      "１．炮二平五　馬８進７ ２．馬二進三，車９平８",
      "炮二平五马８进７马二进三车９平８",
      "FORMAT WXF\nGAME\nRED Alice;;;\nBLACK Bob;;;\nSTART{\n1. C2.5 H8+7 2. H2+3 R9.8\n}END"
    ).foreach(text => assertEquals(moves(text), expected))
    assertEquals(read("炮二平五 马８进７ 红胜").headers("result"), "1-0")

  test("tandem advisors can be identified by file and direction"):
    val expected = moves("A6+5 A4+5 A5+4 A5+6 +A-5")
    assertEquals(moves("A6+5 A4+5 A5+4 A5+6 A4-5"), expected)
    assertEquals(moves("A6+5 A4+5 A5+4 A5+6 仕四退五"), expected)

  test("position imports preserve side and counters without changing internal validation"):
    assert(!Fen.isValid(external))
    for fen <- List(external, s"$external r", s"$external r - -", s"$external w - - 0 0") do
      assertEquals(read(fen).initialFen, startFen)
      assertEquals(XiangqiNotation.importTree(NotationImport(fen, "*")).map(_.initialFen), Right(startFen))
    val black = read(s"""[FEN "$external b - - 17 20"] 20... Nhg8""")
    assertEquals(black.initialFen, startFen.replace("w - - 0 1", "b - - 17 20"))
    assertEquals(black.state.ply, 39)
    assertEquals(moves(s"position fen $external r - - 0 1 moves h2e2"), Vector("h3e3"))
    List(s"$external z", s"$external r - - -1 1", s"$external r - - 0 1 junk", s"$external r - - 0").foreach:
      text => assert(parse(text).isLeft, text)
