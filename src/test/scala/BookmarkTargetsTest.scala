package lila.app.mashup

import java.net.URLDecoder
import java.nio.charset.StandardCharsets.UTF_8

import lila.bookmark.{ Preview, Target }
import lila.core.id.{ GameId, PuzzleId }
import lila.core.study.data.StudyChapterName
import lila.puzzle.Puzzle
import lila.study.ChapterRepo
import lila.xiangqi.{ GameVariant, Xiangqi }

class BookmarkTargetsTest extends munit.FunSuite:
  private def snapshot(variant: GameVariant = GameVariant.Xiangqi) =
    Target("position", "", Some(variant.startFen), Some(variant.key), Some("analysis"))

  test("typed references reject player secrets, foreign paths and injected position fields"):
    List(
      Target("game", "AbC12DeF"),
      Target("study", "1234aBcD"),
      Target("chapter", "1234aBcD/zxCV1234"),
      Target("article", "1234aBcD"),
      Target("puzzle", "X12cD"),
      Target("pro", "g:abc123-ef"),
      Target("pro", "dpxq_online:n:10", database = Some("dpxq"))
    ).foreach(t => assert(BookmarkTargets.valid(t), t.toString))
    List(
      Target("game", "abcdefghWXYZ"),
      Target("game", "//evil.x"),
      Target("study", "1234aBcD", source = Some("study")),
      Target("chapter", "1234aBcD/../../ab"),
      Target("article", "1234aBcD", database = Some("dpxq")),
      Target("puzzle", "X12cD", fen = Some(Xiangqi.startFen)),
      Target("pro", "g:foo?next=oops"),
      Target("pro", "a" * 161),
      Target("pro", "g:foo", database = Some("../../elsewhere")),
      Target("url", "https://elsewhere")
    ).foreach(t => assert(!BookmarkTargets.valid(t), t.toString))

  test("all variants reopen the exact native position, including hidden inventories and three-seat state"):
    GameVariant.values.foreach: variant =>
      val t = snapshot(variant)
      assert(BookmarkTargets.valid(t), variant.key)
      val preview = BookmarkTargets.positionPreview(t, Map.empty, "Analysis").get
      assertEquals(preview.variant, Some(variant.key))
      assertEquals(preview.fen, Some(variant.startFen))
      val prefix = if variant == GameVariant.ThreeKingdoms then "/analysis/threeKingdoms?position="
      else s"/analysis?variant=${variant.key}&fen="
      assert(preview.url.startsWith(prefix))
      assertEquals(URLDecoder.decode(preview.url.drop(prefix.length), UTF_8), variant.startFen)
      assertEquals(preview.sourceUrl, None)

  test("explorer diagrams retain the side to move and reject partial or mislabeled boards"):
    val black = Xiangqi.startFen.replace(" w - - 0 1", " b - - 8 14")
    val t = snapshot().copy(fen = Some(black), source = Some("explorer"))
    assert(BookmarkTargets.valid(t))
    assertEquals(BookmarkTargets.positionPreview(t, Map.empty, "Explorer").flatMap(_.fen), Some(black))
    assert(BookmarkTargets.positionPreview(t, Map.empty, "Explorer").exists(_.url.endsWith("&explorer=1")))
    List(
      t.copy(fen = None),
      t.copy(fen = Some(black.takeWhile(_ != ' '))),
      t.copy(fen = Some(black.replace(" b ", " z "))),
      t.copy(fen = Some(black.replace(" b ", "\tb "))),
      t.copy(fen = Some(black + " #1")),
      t.copy(variant = Some("janggi")),
      t.copy(variant = None),
      t.copy(ply = Some(-1)),
      t.copy(source = Some("article")),
      t.copy(source = Some("position")),
      t.copy(ref = "1234abcd"),
      t.copy(source = Some("game"), ref = "1234abcdWXYZ")
    ).foreach(t => assert(!BookmarkTargets.valid(t), t.toString))

  test("position requests never bypass lost chapter access or accept another chapter's authorization"):
    val chapter = Target("chapter", "abcdefgh/ABCDEFGH")
    val t = snapshot().copy(source = Some(chapter.kind), ref = chapter.ref, ply = Some(42))
    val original = Preview("Study · Chapter", "/study/abcdefgh/ABCDEFGH", variant = Some("xiangqi"))
    assert(BookmarkTargets.valid(t))
    val visible = BookmarkTargets.positionPreview(t, Map(chapter -> original), "Analysis").get
    assert(visible.sourceUrl.exists(_.startsWith("/study/abcdefgh/ABCDEFGH#position=")))
    assert(visible.sourceUrl.exists(_.endsWith("&ply=42")))
    val line = t.copy(path = Some("b3e3/b10c8"))
    assert(BookmarkTargets.valid(line))
    assert(!BookmarkTargets.valid(line.copy(path = Some("b3e3#injected"))))
    assert(!BookmarkTargets.valid(chapter.copy(path = line.path)))
    assert(!BookmarkTargets.valid(snapshot().copy(path = line.path)))
    val opened = BookmarkTargets.positionPreview(line, Map(chapter -> original), "Analysis").get
    assert(opened.sourceUrl.exists(_.endsWith("&ply=42&path=b3e3%2Fb10c8")))
    assertEquals(BookmarkTargets.positionPreview(line, Map.empty, "Analysis"), None)
    assertEquals(visible.title, "Study · Chapter · #42")
    assertEquals(BookmarkTargets.positionPreview(t, Map.empty, "Analysis"), None)
    val other = chapter.copy(ref = "other123/ABCDEFGH")
    assertEquals(BookmarkTargets.positionPreview(t, Map(other -> original), "Analysis"), None)
    val mismatched = original.copy(variant = Some("manchu"))
    assertEquals(BookmarkTargets.positionPreview(t, Map(chapter -> mismatched), "Analysis"), None)

  test("a missing or malformed chapter diagram does not prevent opening the study"):
    val study = Target("study", "abcdefgh")
    val chapter = Target("chapter", "abcdefgh/ABCDEFGH")
    val broken = ChapterRepo.Preview(StudyChapterName("Chapter"), "bad diagram")
    val page = Preview("Study", "/study/abcdefgh")
    assertEquals(BookmarkTargets.studyPreview(study, "Study", None), Some(page))
    assertEquals(BookmarkTargets.studyPreview(study, "Study", Some(broken)), Some(page))
    assertEquals(BookmarkTargets.studyPreview(chapter, "Study", None), None)
    val root = broken.copy(fen = Xiangqi.startFen)
    val expected = Preview("Study · Chapter", "/study/abcdefgh/ABCDEFGH", Some(root.fen), Some("xiangqi"))
    assertEquals(BookmarkTargets.studyPreview(chapter, "Study", Some(root)), Some(expected))

  test("catalog and Three Kingdoms snapshots preserve the source alongside the exact analysis URL"):
    val pro = Target("pro", "g:1")
    val p = snapshot().copy(source = Some(pro.kind), ref = pro.ref, ply = Some(0))
    val catalog = Preview("R - B", "/analysis?game=g%3A1", variant = p.variant)
    val diagram = BookmarkTargets.positionPreview(p, Map(pro -> catalog), "Analysis").get
    assertEquals(diagram.sourceUrl, Some("/analysis?game=g%3A1#0"))
    assertEquals(diagram.fen, p.fen)
    val game = Target("game", "abcdefgh")
    val t = snapshot(GameVariant.ThreeKingdoms).copy(source = Some(game.kind), ref = game.ref, ply = Some(0))
    val triple = Preview("A - B - C", "/three-kingdoms/game/abcdefgh", variant = t.variant)
    val opened = BookmarkTargets.positionPreview(t, Map(game -> triple), "Analysis").get
    assertEquals(opened.sourceUrl, Some(triple.url))
    assertEquals(opened.fen, t.fen)

  test("puzzle previews stop after the setup move and never depend on the solution"):
    val puzzle = Puzzle(
      id = PuzzleId("Abc12"),
      gameId = GameId("secret42"),
      gameSource = None,
      sourceSnapshot = Puzzle.SourceSnapshot(Xiangqi.startFen, Vector.empty, Vector.empty),
      fen = Xiangqi.startFen,
      line = cats.data.NonEmptyList.of(Xiangqi.Uci.unsafe("a4a5"), Xiangqi.Uci.unsafe("a7a6")),
      glicko = lila.rating.Glicko.default,
      plays = 0,
      vote = 1f,
      themes = Set.empty,
      playback = Puzzle.Playback("tactic", Vector(Vector("a7a6")), None)
    )
    val expected = Preview("#Abc12", "/training/Abc12", Some(puzzle.fenAfterInitialMove), Some("xiangqi"))
    val alternative = puzzle.copy(
      line = cats.data.NonEmptyList.of(puzzle.line.head, Xiangqi.Uci.unsafe("b10c8")),
      playback = Puzzle.Playback("mate", Vector(Vector("b10c8")), Some(100))
    )
    assertEquals(BookmarkTargets.puzzlePreview(puzzle, "#Abc12"), Some(expected))
    assertEquals(BookmarkTargets.puzzlePreview(alternative, "#Abc12"), Some(expected))
