package lila.relay

import lila.relay.RelayUpdatePlan.*
import lila.study.MultiPgn
import chess.format.pgn.{ Tag, Tags, PgnStr }

class RelayUpdatePlanTest extends munit.FunSuite:

  import RelayUpdatePlanFixtures.*
  import RelayUpdatePlan.isSameGameBasedOnTags

  def output(input: Input)(check: PartialFunction[Plan, Unit])(using munit.Location): Unit =
    val out = RelayUpdatePlan(input)
    check.applyOrElse(out, _ => fail(s"Unexpected output: $out"))

  test("fixtures"):
    assertEquals(games.size, 5)
    assertEquals(chapters.size, 5)

  test("broadcast node budget counts shared paths once and includes nested alternatives"):
    def root(text: String) =
      lila.study.StudyPgnImport.result(PgnStr(text), Nil).fold(e => fail(e.value), _.root)
    val existing = root("1. a4a5 a7a6 (1... c7c6) *")
    val incoming = root("1. a4a5 a7a6 2. c4c5 (2. e4e5) *")
    assertEquals(RelayUpdatePlan.addedNodes(existing.children, incoming.children), 2)
    assertEquals(RelayUpdatePlan.addedNodes(incoming.children, incoming.children), 0)

  test("add no game to empty relay"):
    val input = Input(Nil, games.take(0))
    assertEquals(RelayUpdatePlan(input), Plan(input, None, Nil, Vector.empty, Nil))

  test("add one game to empty relay"):
    output(Input(Nil, games.take(1))):
      case Plan(_, None, Nil, append, Nil) => assertEquals(append, games.take(1))

  test("add all games to empty relay"):
    output(Input(Nil, games)):
      case Plan(_, None, Nil, append, Nil) => assertEquals(append, games)

  test("add no game to relay with initial chapter"):
    output(Input(List(initialChapter), games.take(0))):
      case Plan(_, None, Nil, Vector(), List(c)) => assertEquals(c, initialChapter)

  test("add one game to relay with initial chapter"):
    output(Input(List(initialChapter), games.take(1))):
      case Plan(_, None, update, Vector(), Nil) =>
        assertEquals(update, List(initialChapter -> games(0)))

  test("add all games to relay with initial chapter"):
    output(Input(List(initialChapter), games)):
      case Plan(_, None, update, append, Nil) =>
        assertEquals(update, List(initialChapter -> games(0)))
        assertEquals(append, games.drop(1))

  test("a named empty relay slot triggers a preview refresh, but a root note protects the chapter"):
    import lila.tree.Node.{ Comment, Comments }
    val firstGame = games.take(1)
    val named = RelayUpdatePlan(List(initialChapter), firstGame)
    assert(named.isJustInitialChapterUpdate)
    val note = Comment(Comment.Id.make, Comment.sanitize("Keep this note"), Comment.Author.Site)
    val annotated = initialChapter.copy(root = initialChapter.root.copy(comments = Comments(List(note))))
    val plan = RelayUpdatePlan(List(annotated), firstGame)
    assert(!plan.isJustInitialChapterUpdate)
    assert(plan.update.isEmpty)
    assertEquals(plan.orphans, List(annotated))
    assertEquals(plan.append, firstGame)

  test("a feed without identifying tags may update its own board but not an unrelated annotated root"):
    import lila.tree.Node.{ Comment, Comments }
    val note = Comment(Comment.Id.make, Comment.sanitize("Keep this note"), Comment.Author.Site)
    val annotated = initialChapter.copy(root = initialChapter.root.copy(comments = Comments(List(note))))
    val fen = lila.xiangqi.Xiangqi.startFen.replace(" w ", " b ")
    val pgn = DgtJson.GameJson(List("i10i9"), None, None, Some(fen)).toPgn(Tags.empty)
    val imported = lila.study.StudyPgnImport.result(pgn, Nil).fold(err => fail(err.value), identity)
    val incoming = RelayGame.fromStudyImport(imported)
    assertNotEquals(incoming.root.fen, annotated.root.fen)
    val games = Vector(incoming)
    val plan = RelayUpdatePlan(List(annotated), games)
    assert(plan.update.isEmpty)
    assertEquals(plan.orphans, List(annotated))
    assertEquals(plan.append, games)
    // The same starting position also matches an empty move prefix.
    val samePosition = RelayGame.iso.to(MultiPgn.split(PgnStr("[Event \"Cup\"]\n\n1. a4a5 *"), Max(1))).head
    assert(isSameGameBasedOnSomeTagsAndFirstMoves(samePosition, annotated))
    assert(RelayUpdatePlan(List(annotated), Vector(samePosition)).update.isEmpty)
    val managed =
      mkChapter(2, Tags.empty).copy(name = annotated.name, relay = Some(lila.study.Chapter.relayInit))
    assertEquals(RelayUpdatePlan(List(managed), games).update, List(managed -> incoming))
    assertEquals(RelayUpdatePlan(List(initialChapter), games).update, List(initialChapter -> incoming))
    assertEquals(RelayUpdatePlan(List(annotated, managed), games).update, List(managed -> incoming))
    val players = mkTags("Alice", "Bob")
    val named = annotated.copy(tags = players)
    val namedGame = incoming.copy(tags = incoming.tags ++ players)
    assertEquals(RelayUpdatePlan(List(named), Vector(namedGame)).update, List(named -> namedGame))
    val board = Tags(List(Tag(_.Board, 2)))
    val assigned = annotated.copy(tags = board)
    val boardGame = incoming.copy(tags = incoming.tags ++ board)
    assertEquals(RelayUpdatePlan(List(assigned), Vector(boardGame)).update, List(assigned -> boardGame))
    val managedWithNote = annotated.copy(relay = managed.relay)
    List(named -> namedGame, assigned -> boardGame, managedWithNote -> incoming).foreach:
      (chapter, changed) =>
        val matching = samePosition.copy(tags = chapter.tags)
        val safe = RelayUpdatePlan(List(chapter), Vector(matching))
        assertEquals(safe.update, List(chapter -> matching))
        assert(safe.validate.isRight)
        val unsafe = RelayUpdatePlan(List(chapter), Vector(changed))
        assertEquals(unsafe.update, List(chapter -> changed))
        assert(unsafe.validate.isLeft, "A matching broadcast must not replace an annotated starting position")

  test("1 chapter, 1 game, matching tags"):
    output(Input(chapters.take(1), games.take(1))):
      case Plan(_, None, update, append, Nil) =>
        assertEquals(update, List(chapters(0) -> games(0)))
        assert(append.isEmpty)

  test("1 chapter, 1 game, not matching tags"):
    output(Input(chapters.take(1), games.drop(1).take(1))):
      case Plan(_, None, Nil, append, orphans) =>
        assertEquals(append, games.drop(1).take(1))
        assertEquals(orphans, chapters.take(1))

  test("1 chapter, 5 games, first matching tags"):
    output(Input(chapters.take(1), games)):
      case Plan(_, None, update, append, Nil) =>
        assertEquals(update, List(chapters(0) -> games(0)))
        assertEquals(append, games.drop(1))

  test("5 chapters, 5 games, matching tags"):
    output(Input(chapters, games)):
      case Plan(_, None, update, append, Nil) =>
        assertEquals(update, chapters.zip(games))
        assert(append.isEmpty)

  test("2 chapters, 2 games, reverse order"):
    val in = Input(chapters.take(2), games.take(2).reverse)
    output(in):
      case Plan(_, reorder, update, Vector(), Nil) =>
        assertEquals(update, in.chapters.reverse.zip(in.games))
        assertEquals(reorder, in.chapters.reverse.map(_.id).some)

  test("5 chapters, 5 games, reverse order"):
    val in = Input(chapters, games.reverse)
    output(in):
      case Plan(_, Some(reorder), update, Vector(), Nil) =>
        assertEquals(update, in.chapters.reverse.zip(in.games))
        assertEquals(reorder, in.chapters.reverse.map(_.id))

  test("5 chapters, 2 games, reverse order"):
    output(Input(chapters, games.take(2).reverse)):
      case Plan(_, None, update, Vector(), orphans) =>
        assertEquals(update, List(chapters(1) -> games(1), chapters(0) -> games(0)))
        assertEquals(orphans, List(chapters(2), chapters(3), chapters(4)))

  test("2 chapters, 3 games, reverse order"):
    // A B, C B A
    val in = Input(chapters.take(2), games.take(3).reverse)
    output(in):
      case Plan(_, Some(reorder), update, append, Nil) =>
        assertEquals(update, List(chapters(1) -> games(1), chapters(0) -> games(0)))
        assertEquals(reorder, in.chapters.reverse.map(_.id))
        assertEquals(append, Vector(games(2)))

  test("repeated pairings"):
    import repeatedPairings.{ games, chapters }
    assertEquals(games.size, 5)
    output(Input(chapters, games)):
      case Plan(_, reorder, update, append, orphans) =>
        assert(reorder.isEmpty)
        assertEquals(update, chapters.zip(games))
        assert(append.isEmpty)
        assert(orphans.isEmpty)

  test("switched boards"):
    import switchedBoards.*
    assertEquals(games.size, 3)
    output(Input(chapters, games)):
      case Plan(_, reorder, update, append, orphans) =>
        assert(reorder.isEmpty)
        assertEquals(update, chapters.zip(games))
        assert(append.isEmpty)
        assert(orphans.isEmpty)
    output(Input(chapters, switchedGames)):
      case Plan(_, reorder, update, append, orphans) =>
        assertEquals(reorder, chapters.reverse.map(_.id).some)
        assertEquals(update, chapters.reverse.zip(switchedGames))
        assert(append.isEmpty)
        assert(orphans.isEmpty)

  def mkTags(w: String, b: String) = Tags(List(Tag("Red", w), Tag(_.Black, b)))

  test("isSameGame based on names only"):
    assert(isSameGameBasedOnTags(mkTags("a", "b"), mkTags("a", "b")), "same names")
    assert(!isSameGameBasedOnTags(mkTags("a", "b"), mkTags("a", "c")), "different names")

  test("isSameGame based on names and round"):
    assert(
      isSameGameBasedOnTags(mkTags("a", "b") + Tag(_.Round, "1.1"), mkTags("a", "b") + Tag(_.Round, "1.1")),
      "same names and round.board"
    )
    assert(
      isSameGameBasedOnTags(mkTags("a", "b") + Tag(_.Round, "1"), mkTags("a", "b") + Tag(_.Round, "1")),
      "same names and round"
    )
    assert(
      !isSameGameBasedOnTags(mkTags("a", "b") + Tag(_.Round, "1.1"), mkTags("a", "b")),
      "same names and missing round"
    )
    assert(
      !isSameGameBasedOnTags(mkTags("a", "b") + Tag(_.Round, "1"), mkTags("a", "b") + Tag(_.Round, "2")),
      "same names and different round"
    )
    assert(
      !isSameGameBasedOnTags(
        mkTags("a", "b") + Tag(_.Round, "1.1"),
        mkTags("a", "b") + Tag(_.Round, "1.2")
      ),
      "same names and different round.board"
    )
    assert(
      !isSameGameBasedOnTags(
        mkTags("a", "b") + Tag(_.Round, "1") + Tag(_.Board, 1),
        mkTags("a", "b") + Tag(_.Round, "1") + Tag(_.Board, 2)
      ),
      "same names and different board"
    )

  test("isSameGame based on some tags and first moves"):
    def mainline(moves: String) =
      if moves.isEmpty then List(lila.tree.Root.default)
      else RelayGame.iso.to(MultiPgn.split(PgnStr(moves), Max(1))).head.root.mainlineNodeList

    assert(sameFirstMoves(mainline("e4e5 e7e6"), mainline("e4e5 e7e6")))
    assert(sameFirstMoves(mainline("e4e5 e7e6"), mainline("e4e5")))
    assert(sameFirstMoves(mainline("e4e5 e7e6"), mainline("")))
    assert(sameFirstMoves(mainline("e4e5 a7a6"), mainline("e4e5")))
    assert(!sameFirstMoves(mainline("i4i5 a7a6"), mainline("e4e5")))
    assert(
      sameFirstMoves(
        mainline("a4a5 a7a6 c4c5 c7c6 e4e5 e7e6 g4g5 g7g6 i4i5 i7i6 b1c3 b10c8 h1g3 h10g8 a1a4 a10a7 i1i4"),
        mainline("a4a5 a7a6 c4c5 c7c6 e4e5 e7e6 g4g5 g7g6 i4i5 i7i6 b1c3 b10c8 h1g3 h10g8 a1a4")
      )
    )
    assert(
      sameFirstMoves(
        mainline("a4a5 a7a6 c4c5 c7c6 e4e5 e7e6 g4g5 g7g6 i4i5 i7i6 b1c3 b10c8 h1g3 h10g8 a1a4 a10a7 i1i4"),
        mainline("a4a5 a7a6 c4c5 c7c6 e4e5 e7e6 g4g5 g7g6 i4i5 i7i6 b1c3 b10c8")
      )
    )
    assert(
      !sameFirstMoves(
        mainline("a4a5 a7a6 c4c5 c7c6 e4e5 e7e6 g4g5 g7g6 i4i5 i7i6 b1c3 b10c8 h1g3 h10g8 a1a4 a10a7 i1i4"),
        mainline("a4a5 a7a6 c4c5 c7c6 e4e5 e7e6 g4g5 g7g6 i4i5 i7i6 b1c3 b10c8 h1g3 h10g8 a1a3")
      )
    )
