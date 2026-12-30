package lila.study

import chess.format.pgn.{ PgnStr, Tags }
import play.api.libs.json.*
import reactivemongo.api.bson.*
import lila.tree.{ Root, Branches }
import lila.tree.Node.{ Shape, Shapes }
import lila.xiangqi.{ Xiangqi, XiangqiRules, UciPath }
import lila.xiangqi.XiangqiJson.given
import lila.xiangqi.adjudication.Ruleset

class NativeStudyTest extends munit.FunSuite:
  import BSONHandlers.given
  private def imported(text: String) =
    StudyPgnImport.result(PgnStr(text), Nil).fold(e => fail(e.value), identity)
  private def path(text: String) = UciPath(text)

  test("only an untouched first chapter in the original scratch study is replaceable"):
    import lila.tree.Node.{ Comment, Comments }
    val owner = UserId("owner")
    val blank = Chapter(
      StudyChapterId("chapter1"),
      StudyId("study001"),
      Chapter.defaultName(1),
      Chapter.Setup(None, Xiangqi.Side.Red),
      Root.default,
      Tags.empty,
      1,
      owner,
      createdAt = nowInstant
    )
    val study = Study(
      blank.studyId,
      StudyName("Native"),
      StudyMembers.empty,
      blank.initialPosition,
      owner,
      lila.core.study.Visibility.`private`,
      Settings.init,
      Study.From.Scratch,
      Study.Likes(0),
      createdAt = nowInstant,
      updatedAt = nowInstant
    )
    val handler = summon[BSONDocumentHandler[Chapter]]
    val stored = handler.readTry(handler.writeTry(blank.updateDenorm).get).get
    assert(Study.WithChapter(study, stored).hasInitialPlaceholder)
    val clone = study.copy(from = Study.From.Study(StudyId("source01")))
    assert(!Study.WithChapter(clone, stored).hasInitialPlaceholder)
    val comment = Comment(Comment.Id.make, Comment.sanitize("Keep me"), Comment.Author.Site)
    val arrow = Shape.Arrow("green", Xiangqi.Square.fromKey("i10").get, Xiangqi.Square.fromKey("i9").get)
    List(
      blank.copy(root = blank.root.copy(comments = Comments(List(comment)))),
      blank.copy(root = blank.root.copy(shapes = Shapes(List(arrow)))),
      blank.copy(root = imported("1. a4a5").root),
      blank.copy(root = imported("[Variant \"Banqi\"]\n*").root),
      blank.copy(description = Some("Keep me")),
      blank.copy(name = StudyChapterName("Opening")),
      blank.copy(setup = blank.setup.copy(orientation = Xiangqi.Side.Black)),
      blank.copy(setup = blank.setup.copy(fromFen = Some(true))),
      blank.copy(practice = Some(true)),
      blank.copy(gamebook = Some(true)),
      blank.copy(ownerId = UserId("contributor")),
      blank.copy(order = 2)
    ).foreach: chapter =>
      assert(!Study.WithChapter(study, chapter).hasInitialPlaceholder)
      assert(!Study.WithChapter(clone, chapter).hasInitialPlaceholder)

  test("explorer insertion starts after the last occurrence, including the final position"):
    val loop = "b1c3/b10c8/c3b1/c8b10"
    def game(moves: String) =
      Root.fromPosition(Xiangqi.Position(moves = path(moves).computeIds)).fold(fail(_), identity)
    val repeated = game(s"$loop/h3e3")
    val root = Root.default
    assertEquals(ExplorerGameApi.continuation(root, repeated).map(_.id.value), List("h3e3"))
    val next = game(s"$loop/b1c3/h10g8")
    val afterHorse = game("b1c3").lastMainlineNode
    assertEquals(ExplorerGameApi.continuation(afterHorse, next).map(_.id.value), List("h10g8"))
    val blackToMove = Root.fromPosition(Xiangqi.Position(initialFen = Xiangqi.startFen.replace(" w ", " b ")))
    assertEquals(ExplorerGameApi.continuation(blackToMove.fold(fail(_), identity), repeated), Nil)
    assertEquals(ExplorerGameApi.continuation(root, game(loop)), Nil)
    assertEquals(ExplorerGameApi.continuation(afterHorse, game(s"$loop/b1c3")), Nil)
    assertEquals(ExplorerGameApi.continuation(repeated.lastMainlineNode, repeated), Nil)
    assertEquals(ExplorerGameApi.continuation(game("a4a5").lastMainlineNode, repeated), Nil)
    assertEquals(ExplorerGameApi.continuation(root, root), Nil)

  test("external algebraic PGN survives study import and native re-export"):
    val chapter = imported("""[White "Alice"] [Black "Bob"] [Variant "Chinese Chess"]
[FEN "rheakaehr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RHEAKAEHR r"]
1. Che3 (1. Cbe3 {alternative}) Nhg8 2. Nhg3 Rih10 1-0""")
    assertEquals(chapter.tags("Red"), Some("Alice"))
    assertEquals(chapter.root.children.toList.map(_.id.value), List("h3e3", "b3e3"))
    assert(chapter.root.nodeAt(path("h3e3/h10g8/h1g3/i10h10")).isDefined)
    val exported = PgnDump.rootToPgn(chapter.root, chapter.tags)(using PgnDump.fullFlags)
    assertEquals(imported(exported.value).root, chapter.root)

  test("Banqi flips sharing a square retain independent branches through storage and export"):
    val chapter = imported("""[Variant "Banqi"]
1. b3(n) (1. b3(P) {Alternative}) 1... c2(K) *""")
    val handler = summon[BSONHandler[Root]]
    val restored = handler.readTry(handler.writeTry(chapter.root).get).get
    assertEquals(restored, chapter.root)
    assertEquals(restored.children.toList.map(_.id.value), List("b3b3~n", "b3b3~P"))
    assertEquals(restored.gameAt(path("b3b3~n/c2c2~K")).toOption.get.states.last.reveal, Some("K"))
    assert(restored.nodeAt(path("b3b3")).isEmpty)
    val exported = PgnDump.rootToPgn(restored, chapter.tags)(using PgnDump.fullFlags)
    assertEquals(imported(exported.value).root, restored)

  test(
    "Jieqi concealed reveals and concealed captures retain distinct branches through BSON, AnaMove and PGN"
  ):
    val chapter = imported(
      """[Variant "Jieqi"]
1. a4a5~soldier (1. a4a5~chariot {Alternative reveal}) 1... c7c6~soldier
2. b3b10~cannon~horse (2. b3b10~cannon~elephant {Different captured piece}) 2... a10b10~chariot
3. h3h10~cannon~chariot *"""
    )
    val handler = summon[BSONHandler[Root]]
    val restored = handler.readTry(handler.writeTry(chapter.root).get).get
    assertEquals(restored, chapter.root)
    assertEquals(restored.children.toList.map(_.id.value), List("a4a5~soldier", "a4a5~chariot"))
    val capParent = restored.nodeAt(path("a4a5~soldier/c7c6~soldier")).get
    assertEquals(
      capParent.children.toList.map(_.id.value),
      List("b3b10~cannon~horse", "b3b10~cannon~elephant")
    )
    // Also verify an already-revealed piece moving and capturing a concealed enemy piece via AnaMove (~~role)
    val after2 = path("a4a5~soldier/c7c6~soldier/b3b10~cannon~horse/a10b10~chariot")
    val revealedMoveBranch = AnaMove(
      Xiangqi.Square.fromKey("a5").get,
      Xiangqi.Square.fromKey("a6").get,
      after2,
      None,
      reveal = None,
      captureReveal = None
    ).branch(restored).fold(e => fail(e.value), identity)
    assertEquals(revealedMoveBranch.id.value, "a5a6")
    val withBranch = restored.withChildren(_.addNodeAt(revealedMoveBranch, after2)).get
    val revealCannon = AnaMove(
      Xiangqi.Square.fromKey("h3").get,
      Xiangqi.Square.fromKey("h6").get,
      path("a4a5~soldier/c7c6~soldier"),
      None,
      reveal = Some("cannon"),
      captureReveal = None
    ).branch(withBranch).fold(e => fail(e.value), identity)
    val tree2 = withBranch.withChildren(_.addNodeAt(revealCannon, path("a4a5~soldier/c7c6~soldier"))).get
    val blackReply = AnaMove(
      Xiangqi.Square.fromKey("c6").get,
      Xiangqi.Square.fromKey("c5").get,
      path("a4a5~soldier/c7c6~soldier/h3h6~cannon"),
      None
    ).branch(tree2).fold(e => fail(e.value), identity)
    val tree3 =
      tree2.withChildren(_.addNodeAt(blackReply, path("a4a5~soldier/c7c6~soldier/h3h6~cannon"))).get
    // Revealed cannon on h6 captures concealed soldier on e6? Wait: h6->h10 jumps h7 to capture h10 concealed horse!
    val revealedCapturesConcealed = AnaMove(
      Xiangqi.Square.fromKey("h6").get,
      Xiangqi.Square.fromKey("h10").get,
      path("a4a5~soldier/c7c6~soldier/h3h6~cannon/c6c5"),
      None,
      reveal = None,
      captureReveal = Some("horse")
    ).branch(tree3).fold(e => fail(e.value), identity)
    assertEquals(revealedCapturesConcealed.id.value, "h6h10~~horse")
    val fullTree = tree3
      .withChildren(
        _.addNodeAt(revealedCapturesConcealed, path("a4a5~soldier/c7c6~soldier/h3h6~cannon/c6c5"))
      )
      .get
    val fullRestored = handler.readTry(handler.writeTry(fullTree).get).get
    assertEquals(fullRestored, fullTree)
    val exported = PgnDump.rootToPgn(fullRestored, chapter.tags)(using PgnDump.fullFlags)
    assertEquals(imported(exported.value).root, fullRestored)

    // LocalAnalysis merges Jieqi evaluations cleanly even when best root move is a concealed piece
    val merged = LocalAnalysis.merge(
      chapter.root,
      LocalAnalysis.Data(
        initialFen = chapter.root.fen.value,
        ruleset = chapter.root.ruleset.key,
        nodes = List(
          LocalAnalysis.NodeEvaluation("", LocalAnalysis.Evaluation(Some(25), None, 10, List("i4i5"))),
          LocalAnalysis.NodeEvaluation(
            "a4a5~soldier",
            LocalAnalysis.Evaluation(Some(-40), None, 10, List("c7c6"))
          )
        ),
        includeAdviceBranches = Some(true)
      )
    )
    assert(merged.isRight, merged.toString)

  test("mixed variants across chapters support every variant except Three Kingdoms"):
    val variants = lila.xiangqi.GameVariant.values.toList
    assertEquals(
      variants.filter(lila.xiangqi.VariantPolicy.study).map(_.key).toSet,
      Set("xiangqi", "jieqi", "banqi", "minixiangqi", "manchu", "jungle", "janggi")
    )
    assert(!lila.xiangqi.VariantPolicy.study(lila.xiangqi.GameVariant.ThreeKingdoms))

    val docs = List(
      """[Variant "Xiangqi"]
1. h3e3 h10g8 *""",
      """[Variant "Jieqi"]
1. a4a5~soldier a7a6~soldier *""",
      """[Variant "Banqi"]
1. a1(K) b1(p) *""",
      """[Variant "Mini Xiangqi"]
1. a2a3 a6a5 *""",
      """[Variant "Manchu+"]
1. h3e3 a10b8 *""",
      """[Variant "Jungle Chess"]
1. a3a4 a7a6 *""",
      """[Variant "Janggi"]
1. e2e2 e9e9 *"""
    )
    val combined = MultiPgn.split(PgnStr(docs.mkString("\n\n")), Max(10)).value
    assertEquals(combined.size, 7)
    val chapters = combined.map(doc => imported(doc.value))
    assertEquals(
      chapters.map(_.root.state.variant),
      List("xiangqi", "jieqi", "banqi", "minixiangqi", "manchu", "jungle", "janggi")
    )
    val handler = summon[BSONHandler[Root]]
    chapters.foreach: chap =>
      val roundTripped = handler.readTry(handler.writeTry(chap.root).get).get
      assertEquals(roundTripped, chap.root)
      val dumped = PgnDump.rootToPgn(roundTripped, chap.tags)(using PgnDump.fullFlags)
      assertEquals(imported(dumped.value).root, roundTripped)

  test("historical tandem pawn BSON loads by verified coordinate and position"):
    // Literal persisted schema and pre-canonical labels; do not generate with today's writer.
    val first = BSONDocument(
      "p" -> 1,
      "u" -> "a7a8",
      "notation" -> "+P+1",
      "chineseNotation" -> "前兵进一",
      "f" -> "5k3/9/P8/9/2P6/P8/2P6/9/9/4K4 b - - 1 1",
      "o" -> BSONArray()
    )
    val root = BSONDocument(
      "p" -> 0,
      "ruleset" -> "unrestricted-v1",
      "o" -> BSONArray("a7a8"),
      "f" -> "5k3/9/9/P8/2P6/P8/2P6/9/9/4K4 w - - 0 1"
    )
    val document = BSONDocument("_" -> root, "a7a8" -> first)
    val handler = summon[BSONHandler[Root]]
    val restored = handler.readTry(document).get
    assertEquals(restored.children.toList.head.move.notation, "19+1")
    val exported = PgnDump.rootToPgn(restored, Tags.empty)(using PgnDump.fullFlags)
    assertEquals(imported(exported.value).root, restored)
    for change <- List(
        BSONDocument("u" -> "c6c7"),
        BSONDocument("p" -> 3),
        BSONDocument("f" -> root.getAsOpt[String]("f").get),
        BSONDocument("notation" -> "-P+1"),
        BSONDocument("chineseNotation" -> "后兵进一")
      )
    do assert(handler.readTry(document ++ BSONDocument("a7a8" -> (first ++ change))).isFailure)

  private val notation = """[Red "Alice"]
[Black "Bob"]
[Event "Native study"]
[CustomData "Keep me"]
[Result "*"]
{Root [%csl Gi10][%cal Ri10i9][%clk 0:03:00.25][%eval 0.32,18]} $1
1. i1i2 {Main [%clk 0:02:59.87][%emt 0:00:00.38]} (1. a1a2 {Alternative} a10a9) i10i9
(1... b10c8 {Nested [%cal Bi10i1]} 2. a1a2) 2. i2i3 *
"""

  test("native identity preserves file i, rank ten, branches and annotation metadata"):
    val value = imported(notation)
    assertEquals(value.root.children.toList.map(_.id.value), List("i1i2", "a1a2"))
    val branch = value.root.nodeAt(path("i1i2/i10i9")).get
    assertEquals(branch.moveOption.get.uci.value, "i10i9")
    assertEquals(value.root.clock.get.centis.value, 18025)
    assertEquals(value.root.eval.get.cp.get.value, 32)
    assertEquals(value.root.evaluationDepth, Some(18))
    assertEquals(value.root.glyphs.toList.map(_.id), List(1))
    assertEquals(value.tags("customdata"), Some("Keep me"))
    assertEquals(value.root.shapes.value.size, 2)

  test("clearing annotations drops evaluations and depths on the root and every variation"):
    val root = imported(
      notation
        .replace("{Main ", "{Main [%eval -0.50,16] ")
        .replace("{Nested ", "{Nested [%eval 1.20,20] ")
    ).root
    val main = path("i1i2")
    val side = path("i1i2/b10c8")
    val positions = List(UciPath.root, main, side)
    positions.foreach: p =>
      assert(root.nodeAt(p).exists(n => n.eval.isDefined && n.evaluationDepth.isDefined))
    val cleared = root.clearAnnotationsRecursively
    val handler = summon[BSONHandler[Root]]
    val saved = handler.readTry(handler.writeTry(cleared).get).get
    positions.foreach: p =>
      val node = saved.nodeAt(p).get
      assertEquals(node.eval, None)
      assertEquals(node.evaluationDepth, None)
      assertEquals(node.clock, root.nodeAt(p).get.clock)
    assertEquals(saved.mainlinePath, root.mainlinePath)
    assert(saved.pathExists(path("i1i2/b10c8/a1a2")))
    assert(!PgnDump.rootToPgn(saved, Tags.empty)(using PgnDump.fullFlags).value.contains("[%eval"))

  test("BSON flat targeted paths and import-export round trip preserve full semantics"):
    val value = imported(notation)
    val handler = summon[BSONHandler[Root]]
    val document = handler.writeTry(value.root).get.asInstanceOf[BSONDocument]
    assert(document.contains("i1i2/i10i9/i2i3"))
    val restored = handler.readTry(document).get
    assertEquals(restored, value.root)
    val exported = PgnDump.rootToPgn(restored, value.tags)(using PgnDump.fullFlags)
    val reimported = imported(exported.value)
    val exportedAgain = PgnDump.rootToPgn(reimported.root, reimported.tags)(using PgnDump.fullFlags)
    assertEquals(exportedAgain, exported)

  test("illegal variations and corrupted paths are explicit errors"):
    assert(StudyPgnImport.result(PgnStr("1. a4a5 (1. i1i10)"), Nil).isLeft)
    assert(StudyPgnImport.result(PgnStr("1. a4a5 {[%cal Gi10z9]}"), Nil).isLeft)
    List("a4a5/", "/a4a5", "a4a5//a7a6", "i:i9", "a1a2garbage").foreach(p => assert(UciPath.from(p).isLeft))

  test("multiline descriptions survive canonical export and batch import with both moves"):
    val root = imported("1. i4i5 i7i6 *").root
    val descriptions = List("\n", "\r\n", "\r").map: newline =>
      List("象棋 lesson", "", "[Event \"quoted\"]", "Backslash \\ and literal \\n", "Last line")
        .mkString(newline)
    val documents = descriptions.map: description =>
      val tags = Tags(List(chess.format.pgn.Tag("ChapterDescription", description)))
      PgnDump.rootToPgn(root, tags)(using PgnDump.fullFlags)
    val split = MultiPgn.split(PgnStr(documents.map(_.value).mkString("\n\n")), Max(3)).value
    assertEquals(split.map(_.value), documents.map(_.value.trim))
    split
      .zip(descriptions)
      .foreach: (document, description) =>
        val restored = imported(document.value)
        assertEquals(restored.metadata.description, Some(description))
        assertEquals(restored.root, root)
        assertEquals(restored.root.mainlinePath, path("i4i5/i7i6"))
        assertEquals(
          PgnDump.rootToPgn(restored.root, restored.tags)(using PgnDump.fullFlags).value.trim,
          document.value
        )

  test("malformed persisted moves and orphan nodes fail without truncation"):
    val root = imported("1. a4a5 a7a6").root
    val handler = summon[BSONHandler[Root]]
    val document = handler.writeTry(root).get.asInstanceOf[BSONDocument]
    val first = document.getAsOpt[BSONDocument]("a4a5").get
    val corrupt = document ++ BSONDocument("a4a5" -> (first ++ BSONDocument("u" -> "a4a10")))
    assert(handler.readTry(corrupt).isFailure)
    val orphan =
      BSONDocument(document.elements.toList.filterNot(_.name == "a4a5").map(e => e.name -> e.value))
    assert(handler.readTry(orphan).isFailure)

  test("move creation uses full branch adjudication history"):
    val example = lila.xiangqi.SpecialRulesExamples.singlePiece
    val notation = s"[FEN \"${example.initialFen}\"]\n[Ruleset \"${example.ruleset.key}\"]\n" + example.moves
      .take(12)
      .map(_.value)
      .mkString(" ")
    val value = imported(notation)
    val path = value.root.mainlinePath
    val game = value.root.gameAt(path).toOption.get
    assertEquals(game.moves, path.computeIds)
    assertEquals(game.ruleset, Ruleset.Tiantian)
    assert(XiangqiRules.move(game, example.moves(12)).isLeft)
    val snapshot = Xiangqi.Position(initialFen = game.state.fen)
    assert(XiangqiRules.move(snapshot, example.moves(12)).isRight)

  test("JSON has native literal identities, state and notation without chess adapters"):
    val root = imported("1. i1i2 i10i9").root
    val js = Json.toJson(root)(using lila.tree.Node.defaultNodeJsonWriter)
    assertEquals((js \ "ruleset").as[String], "unrestricted-v1")
    val first = (js \ "children")(0)
    assertEquals((first \ "id").as[String], "i1i2")
    assert((first \ "notation").asOpt[String].isDefined)
    assert((first \ "san").isEmpty)
    assertEquals((first \ "state" \ "turn").as[String], "black")

  test("duplicate insertion preserves sibling ordering and annotations"):
    val root = imported("1. a4a5 (1. c4c5)").root
    val duplicate = root.children.toList.head
    val next = root.addChild(duplicate)
    assertEquals(next.children.toList.map(_.id), root.children.toList.map(_.id))

  test("promotion, forced variations, delete and custom start ply use canonical paths"):
    val root = imported("1. a4a5 (1. c4c5)").root
    val promoted = root.withChildren(_.promoteToMainlineAt(path("c4c5"))).get
    assertEquals(promoted.mainlinePath, path("c4c5"))
    val forced = promoted.forceVariationAt(true, path("c4c5")).get
    assertEquals(forced.mainlinePath, path("a4a5"))
    val deleted = forced.withChildren(_.deleteNodeAt(path("c4c5"))).get
    assertEquals(deleted.children.toList.size, 1)
    val custom =
      Root.fromPosition(Xiangqi.Position(initialFen = Xiangqi.startFen.replace("0 1", "0 20"))).toOption.get
    assertEquals(custom.lastMainlinePly.value, 38)

  test("offline analysis migration resolves native notation with full source context"):
    val position = Xiangqi.Position(moves = Vector(Xiangqi.Uci.unsafe("a4a5")))
    assertEquals(lila.tree.NativeAnalysisMigration.convert("12,,P9+1,a4a5", position), Right("12,,a4a5,a4a5"))
    assert(lila.tree.NativeAnalysisMigration.convert("12,,Qh5,a4a5", position).isLeft)

  test("offline analysis migration resolves ambiguous pawns only from recorded evidence"):
    val position = Xiangqi.Position(
      initialFen = "4k4/9/9/9/9/2p1p4/9/2p1p4/9/5K3 b - - 0 1",
      moves = Vector(Xiangqi.Uci.unsafe("e3d3"))
    )
    val game = XiangqiRules.game(position.copy(moves = Vector.empty)).toOption.get
    assert(XiangqiRules.resolveNotation(game, "+p=4").isLeft)
    assertEquals(
      XiangqiRules.notationCandidates(game, "+p=4").toOption.get.toSet,
      Set(Xiangqi.Uci.unsafe("c3d3"), Xiangqi.Uci.unsafe("e3d3"))
    )
    assertEquals(
      lila.tree.NativeAnalysisMigration.convert("12,,+p=4,e3d3", position),
      Right("12,,e3d3,e3d3")
    )
    assertEquals(
      lila.tree.NativeAnalysisMigration.convert("12,,+p=4 K4=5 p5+1", position),
      Right("12,,e3d3 f1e1 e5e4")
    )
    assert(lila.tree.NativeAnalysisMigration.convert("12,,+p=4", position).isLeft)
    assert(lila.tree.NativeAnalysisMigration.convert("12,,+p=4,e5e4", position).isLeft)

  test("native child order survives physical BSON field reordering"):
    val root = imported("1. a4a5 (1. c4c5) (1. i4i5)").root
      .withChildren(_.promoteToMainlineAt(path("i4i5")))
      .get
    val handler = summon[BSONHandler[Root]]
    val document = handler.writeTry(root).get.asInstanceOf[BSONDocument]
    val shuffled = BSONDocument(document.elements.toList.reverse.map(e => e.name -> e.value))
    assertEquals(handler.readTry(shuffled).get.children.toList.map(_.id), root.children.toList.map(_.id))
    val missingOrder = shuffled ++ BSONDocument(
      "_" ->
        (shuffled.getAsTry[BSONDocument]("_").get ++ BSONDocument("o" -> BSONArray("a4a5")))
    )
    assert(handler.readTry(missingOrder).isFailure)

  test("elapsed clocks follow each branch and explicit clocks retain precedence"):
    val root = imported("""[TimeControl "60+2"]
1. a4a5 {[%emt 0:00:03]} (1. c4c5 {[%emt 0:00:10]}) a7a6 {[%clk 0:00:58]} 2. a5a6 {[%emt 0:00:04]}
""").root
    assertEquals(root.clock.get.centis.value, 6000)
    assertEquals(root.nodeAt(path("a4a5")).get.clock.get.centis.value, 5900)
    assertEquals(root.nodeAt(path("c4c5")).get.clock.get.centis.value, 5200)
    assertEquals(root.nodeAt(path("a4a5/a7a6/a5a6")).get.clock.get.centis.value, 5700)
    assert(StudyPgnImport.result(PgnStr("[TimeControl \"1\"] 1. a4a5 {[%emt 0:00:03]}"), Nil).isLeft)

  test("teaching, forced variations, numeric glyphs and chapter metadata round trip"):
    val root = imported("1. a4a5 $255 (1. c4c5 $0)").root
      .setGamebookAt(
        lila.tree.Node.Gamebook(Some("Try [again] \"红\"\n{variation}"), Some("Hint \\ ]")),
        UciPath.root
      )
      .get
      .forceVariationAt(true, path("a4a5"))
      .get
    val tags = Tags(
      List(
        chess.format.pgn.Tag("ChapterMode", "conceal"),
        chess.format.pgn.Tag("ConcealPly", "1"),
        chess.format.pgn.Tag("Orientation", "black"),
        chess.format.pgn.Tag("ChapterDescription", "Lesson description")
      )
    )
    val restored = imported(PgnDump.rootToPgn(root, tags)(using PgnDump.fullFlags).value)
    assertEquals(restored.root.gamebook, root.gamebook)
    assertEquals(restored.root.mainlinePath, path("c4c5"))
    assertEquals(restored.root.children.toList.map(_.glyphs.toList.map(_.id)), List(List(255), List(0)))
    assertEquals(restored.metadata.mode, Some(ChapterMaker.Mode.Conceal))
    assertEquals(restored.metadata.conceal.map(_.value), Some(1))
    assertEquals(restored.metadata.orientation, Some(Xiangqi.Side.Black))
    assertEquals(restored.metadata.description, Some("Lesson description"))

  test("native positions retain history and repeated source annotation merges are idempotent"):
    val source = imported("1. a4a5 {A} a7a6 {B}").root
    val fromPosition =
      Root.fromPosition(Xiangqi.Position(moves = source.mainlinePath.computeIds)).toOption.get
    assertEquals(fromPosition.mainlinePath, source.mainlinePath)
    assertEquals(fromPosition.gameAt(source.mainlinePath).toOption.get.moves, source.mainlinePath.computeIds)
    val same = imported("1. a4a5 {A} a7a6 {B}").root
    assertEquals(source.merge(same), source)

  test("conflicting external participant aliases fail explicitly"):
    assert(StudyPgnImport.result(PgnStr("[White \"A\"] [Red \"B\"] 1. a4a5"), Nil).isLeft)
    assertEquals(imported("[White \"A\"] [Red \"A\"] 1. a4a5").tags("Red"), Some("A"))

  test("GIF frames retain both native clocks including the root"):
    val value = imported("[TimeControl \"60\"] 1. i1i2 {[%clk 0:00:59.25]} i10i9 {[%clk 0:00:58.50]}")
    val chapter = Chapter(
      StudyChapterId("chapter1"),
      StudyId("study001"),
      StudyChapterName("Clocks"),
      Chapter.Setup(None, Xiangqi.Side.Red),
      value.root,
      value.tags,
      1,
      UserId("owner"),
      createdAt = nowInstant
    )
    val frames = GifExport.frames(chapter, true).value
    assertEquals((frames(0) \ "clock" \ "red").as[Int], 6000)
    assertEquals((frames(0) \ "clock" \ "black").as[Int], 6000)
    assertEquals((frames(1) \ "clock" \ "red").as[Int], 5925)
    assertEquals((frames(1) \ "clock" \ "black").as[Int], 6000)
    assertEquals((frames(2) \ "clock" \ "red").as[Int], 5925)
    assertEquals((frames(2) \ "clock" \ "black").as[Int], 5850)

  test("canonical full-tree transport preserves forced sibling order and all 600 plies"):
    val forced = imported("1. a4a5 (1. c4c5)").root.forceVariationAt(true, path("a4a5")).get
    val ordered = lila.tree.Node.writeJson(forced)
    assertEquals(
      (ordered \ "children").as[JsArray].value.map(child => (child \ "id").as[String]).toList,
      List("a4a5", "c4c5")
    )
    val moves = Vector.fill(150)(Vector("b1c3", "b10c8", "c3b1", "c8b10")).flatten.map(Xiangqi.Uci.unsafe)
    val root = Root
      .fromPosition(Xiangqi.Position(moves = moves, ruleset = lila.xiangqi.adjudication.Ruleset.Unrestricted))
      .toOption
      .get
    var json: JsValue = lila.tree.Node.writeJson(root)
    // Full trees are outbound browser data. Play's bounded request parser is not
    // the consumer; retain its lower inbound limit while checking every emitted move.
    val encoded = Json.stringify(json)
    assertEquals("\"uci\":".r.findAllMatchIn(encoded).size, 600)
    var count = 0
    while (json \ "children").as[JsArray].value.nonEmpty do
      json = (json \ "children")(0)
      count += 1
    assertEquals(count, 600)

  test("notation round trip preserves every contributor and comment identity"):
    import lila.tree.Node.{ Comment, Comments }
    val comments = List(
      Comment(
        Comment.Id("own1"),
        chess.format.pgn.Comment("Owner {literal} [%eval 1.0]"),
        Comment.Author.User(UserId("owner"), "Owner")
      ),
      Comment(
        Comment.Id("con1"),
        chess.format.pgn.Comment("Contributor"),
        Comment.Author.User(UserId("contributor"), "Contributor")
      ),
      Comment(Comment.Id("ext1"), chess.format.pgn.Comment("External"), Comment.Author.External("lixiangqi")),
      Comment(Comment.Id("sit1"), chess.format.pgn.Comment("Engine"), Comment.Author.Site)
    )
    val root = imported("1. a4a5").root.copy(comments = Comments(comments))
    val restored = imported(PgnDump.rootToPgn(root, Tags.empty)(using PgnDump.fullFlags).value).root
    assertEquals(restored.comments, root.comments)

  test("promotion ordering with forced siblings before the main line matches browser semantics"):
    val root = imported("""1. a4a5 {Before [%clk 0:01:00]}
(1. i4i5 {Main} a7a6 {Sibling} (1... i7i6 {Selected [%clk 0:00:59]}))
(1. c4c5 {After}) *""").root
      .forceVariationAt(true, path("a4a5"))
      .get
      .forceVariationAt(true, path("c4c5"))
      .get
      .forceVariationAt(true, path("i4i5/a7a6"))
      .get
      .forceVariationAt(true, path("i4i5/i7i6"))
      .get
    val before = root.children.toList.head
    val main = root.children.toList(1)
    val after = root.children.toList(2)
    val expectedMain = main.copy(children =
      Branches(
        main.children.toList.last.copy(forceVariation = false) :: main.children.toList.init
      )
    )
    val target = path("i4i5/i7i6")
    val oneLevel = root.children.promoteUpAt(target).get
    assert(oneLevel._2)
    assertEquals(oneLevel._1.toList, List(before, expectedMain, after))
    val full = root.children.promoteToMainlineAt(target).get
    assertEquals(full.toList, List(expectedMain, before, after))
    val handler = summon[BSONHandler[Root]]
    for children <- List(oneLevel._1, full) do
      val promoted = root.copy(children = children)
      assertEquals(promoted.mainlinePath, target)
      assertEquals(handler.readTry(handler.writeTry(promoted).get).get, promoted)

  test("one-level promotion restores a forced only child and survives BSON reload"):
    val root = imported("1. a4a5 {Keep [%clk 0:01:00.25]} *").root
      .forceVariationAt(true, path("a4a5"))
      .get
    val (children, done) = root.children.promoteUpAt(path("a4a5")).getOrElse(fail("Promotion rejected"))
    assert(done)
    val promoted = root.copy(children = children)
    assertEquals(promoted.mainlinePath, path("a4a5"))
    assertEquals(children.toList, root.children.toList.map(_.copy(forceVariation = false)))
    assertEquals(children.promoteUpAt(path("a4a5")), Some(children -> false))
    val handler = summon[BSONHandler[Root]]
    assertEquals(handler.readTry(handler.writeTry(promoted).get).get, promoted)

  test("one-level promotion crosses a forced-only ancestor without promoting it"):
    val root = imported("1. a4a5 a7a6 (1... c7c6) 2. c4c5 *").root
      .forceVariationAt(true, path("a4a5"))
      .get
      .forceVariationAt(true, path("a4a5/a7a6"))
      .get
      .forceVariationAt(true, path("a4a5/c7c6"))
      .get
    val target = path("a4a5/a7a6/c4c5")
    val (children, done) = root.children.promoteUpAt(target).getOrElse(fail("Nested promotion rejected"))
    assert(done)
    val parent = children.toList.head
    assert(parent.forceVariation)
    assertEquals(
      parent.children.toList,
      root.children.toList.head.children.toList.map: child =>
        if child.id.value == "a7a6" then child.copy(forceVariation = false) else child
    )
    val next = children.promoteUpAt(target).get._1
    assertEquals(root.copy(children = next).mainlinePath, target)
    assertEquals(root.children.promoteToMainlineAt(target), Some(next))

  test("sibling reorder retains subtrees, annotations and order across BSON reload"):
    val root = imported("1. a4a5 {First} (1. c4c5 {Second} c7c6) (1. i4i5 {Third}) *").root
    val reordered = root.children.reorderSibling(path("i4i5"), path("c4c5")).get
    assertEquals(root.children.reorderSibling(path("a4a5"), path("c4c5")), None)
    assertEquals(root.children.reorderSibling(path("c4c5"), path("a4a5")), None)
    val original = root.children.toList
    assertEquals(reordered.toList, List(original.head, original(2), original(1)))
    assertEquals(reordered.reorderSibling(path("i4i5"), path("c4c5/c7c6")), None)
    val handler = summon[BSONHandler[Root]]
    val updated = root.copy(children = reordered)
    assertEquals(handler.readTry(handler.writeTry(updated).get).get, updated)

  test("promotion reorders only the selected branch and preserves every sibling flag and annotation"):
    val root = imported("1. a4a5 {First} (1. c4c5 {Second}) (1. i4i5 {Third}) *").root
    for forcedOnly <- List(false, true) do
      val original = root.copy(children = Branches(root.children.toList.map: child =>
        child.copy(forceVariation = forcedOnly || child.id.value == "i4i5")))
      val selected = original.children.toList.last
      val expected = selected.copy(forceVariation = false) :: original.children.toList.init
      val (children, done) = original.children.promoteUpAt(path("i4i5")).getOrElse(fail("Promotion rejected"))
      assert(done)
      assertEquals(children.toList, expected)
      assertEquals(original.children.promoteToMainlineAt(path("i4i5")).map(_.toList), Some(expected))
      assertEquals(original.children.promoteUpAt(path("a4a5/a7a6")), None)
      assertEquals(original.children.promoteUpAt(UciPath.root), Some(original.children -> false))

  test("forced-only study export preserves branch results independently of the chapter result"):
    val value = imported("""[Result "0-1"]
1. a4a5 {[%study {"forceVariation":true}] [%nodeResult 1-0] Keep}
(1. i4i5 {[%study {"forceVariation":true}] [%nodeResult *]} i7i6)
a7a6 {[%study {"forceVariation":true}] [%nodeResult 1/2-1/2]} 0-1""")
    val exported = PgnDump.rootToPgn(value.root, value.tags)(using PgnDump.fullFlags)
    val restored = imported(exported.value)
    assertEquals(restored.root, value.root)
    assertEquals(restored.tags("Result"), value.tags("Result"))
    assertEquals(restored.root.mainlinePath, UciPath.root)
    assertEquals(restored.root.children.toList.map(_.id.value), List("a4a5", "i4i5"))

  test("renaming an imported inline title preserves the comment identity, author and current body"):
    val chapter = imported("""[Variant "Xiangqi"]
1. a4a5 {[%title A] Imported body} *""")
    val original = chapter.root.children.toList.head.comments.value.head
    val other = original.copy(id = lila.tree.Node.Comment.Id.make)
    val comments = lila.tree.Node.Comments(List(other, original))
    val (updated, edited) = comments.withInlineTitle(original.id, "B]").toOption.get
    assertEquals(updated.value, List(other, edited))
    assert(comments.withInlineTitle(lila.tree.Node.Comment.Id("missing"), "C").isLeft)
    assertEquals(edited.id, original.id)
    assertEquals(edited.by, original.by)
    assertEquals(edited.text.value, "[%title B\\]] Imported body")
    assertEquals(edited.withInlineTitle("").toOption.get.text.value, "Imported body")
    assert(original.withInlineTitle("x" * 121).isLeft)
