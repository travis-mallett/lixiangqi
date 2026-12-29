package lila.study

import chess.format.pgn.PgnStr
import reactivemongo.api.bson.{ BSONArray, BSONDocument }

import lila.tree.Root
import lila.xiangqi.UciPath

class StoredBranchIntegrityTest extends munit.FunSuite:
  import BSONHandlers.given
  import Node.BsonFields as F

  private val codec = summon[lila.db.BSON[Root]]

  private def stored(text: String) =
    val root = StudyPgnImport.result(PgnStr(text), Nil).fold(e => fail(e.value), identity).root
    val document = codec.write(root)
    assertEquals(codec.read(document), root)
    document

  test("a nested promotion changes the main line without moving annotations to the other branch"):
    val doc = stored("1. i1i2 i10i9 {Original} (1... b10c8 {Alternative} 2. a1a2) 2. i2i3 *")
    val parent = doc.getAsTry[BSONDocument]("i1i2").get
    def reorder(order: BSONArray) =
      (doc -- "i1i2") ++ BSONDocument("i1i2" -> ((parent -- F.order) ++ BSONDocument(F.order -> order)))

    val promoted = codec.read(reorder(BSONArray("b10c8", "i10i9")))
    assertEquals(promoted.mainlinePath, UciPath("i1i2/b10c8/a1a2"))
    val original = promoted.nodeAt(UciPath("i1i2/i10i9")).get
    assertEquals(original.comments.value.map(_.text.value), List("Original"))
    assert(promoted.pathExists(UciPath("i1i2/i10i9/i2i3")))
    assertEquals(promoted.mainline(1).comments.value.map(_.text.value), List("Alternative"))

    for order <- List(
        BSONArray("i10i9"),
        BSONArray("b10c8", "i10i9", "i10i9"),
        BSONArray("i10i9", "b10c8", "a10a9")
      )
    do assert(codec.readTry(reorder(order)).isFailure)
    assert(codec.readTry((doc -- "i1i2") ++ BSONDocument("i1i2" -> (parent -- F.order))).isFailure)

  test("a legal sibling's complete cached move cannot be substituted under a different path"):
    val doc = stored("1. i1i2 i10i9 (1... b10c8) *")
    val sibling = doc.getAsTry[BSONDocument]("i1i2/b10c8").get
    val corrupt = (doc -- "i1i2/i10i9") ++ BSONDocument("i1i2/i10i9" -> sibling)
    assert(codec.readTry(corrupt).isFailure)

  test("concealed capture branches remain distinct even when their visible boards coincide"):
    val doc = stored("""[Variant "Jieqi"]
1. b3b10~cannon~horse (1. b3b10~cannon~elephant) *""")
    val horse = "b3b10~cannon~horse"
    val elephant = "b3b10~cannon~elephant"
    val root = codec.read(doc)
    val first = root.nodeAt(UciPath(horse)).get.state
    val second = root.nodeAt(UciPath(elephant)).get.state
    assertEquals(first.fen, second.fen)
    assertEquals(first.captures.head.role, Some("horse"))
    assertEquals(second.captures.head.role, Some("elephant"))
    val changed = doc.getAsTry[BSONDocument](horse).get -- F.captureReveal
    val wrongRole = changed ++ BSONDocument(F.captureReveal -> "elephant")
    assert(codec.readTry((doc -- horse) ++ BSONDocument(horse -> wrongRole)).isFailure)
