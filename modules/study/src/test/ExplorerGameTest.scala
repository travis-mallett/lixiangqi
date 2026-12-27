package lila.study

import chess.format.pgn.Tags
import play.api.libs.json.*

import lila.core.config.BaseUrl
import lila.tree.{ Branches, Root }
import lila.tree.Node.{ Comment, Comments }
import lila.xiangqi.{ UciPath, Xiangqi, XiangqiRules }

class ExplorerGameTest extends munit.FunSuite:
  given Executor = scala.concurrent.ExecutionContext.global

  private val catalogId = "g:0123456789abcdef0123456789abcdef"
  private val localId = GameId("local001")
  private val site = BaseUrl("https://site.example")
  private val endpoint = "http://explorer.example/"

  private def request(id: String, insert: Boolean) =
    import StudySocket.Protocol.In.given
    Json.obj("ch" -> "chapter1", "path" -> "", "gameId" -> id, "insert" -> insert).validate[ExplorerGame]

  private def position(moves: String, path: String): Position =
    val root = Root.fromPosition(Xiangqi.Position(moves = UciPath(moves).computeIds)).fold(fail(_), identity)
    val chapter = Chapter.make(
      studyId = StudyId("study001"),
      name = StudyChapterName("Explorer"),
      setup = Chapter.Setup(None, Xiangqi.Side.Red),
      root = root,
      tags = Tags.empty,
      order = 1,
      ownerId = UserId("owner"),
      practice = false,
      gamebook = false,
      conceal = None
    )
    Position(chapter, UciPath(path))

  private def catalog(data: JsObject) = ExplorerGameApi(
    _ => fail("Catalog games must not reach the local game importer"),
    _ => fail("Catalog games carry their own player names"),
    site,
    endpoint,
    (url, body) =>
      assertEquals(url, "http://explorer.example/games/game")
      assertEquals(body, Json.obj("id" -> catalogId))
      fuccess(Some(data))
  )

  private val game = Json.obj(
    "id" -> catalogId,
    "red" -> Json.obj("name" -> "Red"),
    "black" -> Json.obj("name" -> "Black"),
    "winner" -> "black",
    "event" -> "Cup",
    "year" -> 2024,
    "moves" -> List("b1c3", "b10c8", "c3b1", "c8b10", "h3e3", "h10g8")
  )

  test("study socket accepts exact local and canonical catalog IDs only"):
    assertEquals(request(localId.value, true).get.gameId, ExplorerGameId.Local(localId))
    assertEquals(request(catalogId, false).get.gameId, ExplorerGameId.Catalog(catalogId))
    List(
      "",
      "local00",
      "local001more",
      "g:123456",
      catalogId.dropRight(1),
      catalogId + "0",
      catalogId.dropRight(1) + "x",
      "x:" + catalogId.drop(2)
    ).foreach: id =>
      assert(request(id, true).isError, id)

  test("quoting preserves site notes, other citations and user comments and skips a duplicate"):
    val note = Comment(Comment.Id.make, Comment.sanitize("Analysis"), Comment.Author.Site)
    val previous = note.copy(id = Comment.Id.make, text = Comment.sanitize("https://site.example/local001"))
    val author = Comment.Author.User(UserId("alice"), "Alice")
    val user = Comment(Comment.Id.make, Comment.sanitize("My note"), author)
    val original = Comments(List(note, previous, user))
    val api = catalog(game)
    val id = request(catalogId, false).get.gameId
    for
      quoted <- api.quote(id, original)
      duplicate <- api.quote(id, quoted.get._1)
    yield
      val (updated, citation) = quoted.get
      assertEquals(updated.value, original.value :+ citation)
      assertEquals(citation.by, Comment.Author.Site)
      assertEquals(duplicate, None)

  test("catalog insertion matches a repeated custom position, skips known moves and quotes the source"):
    val destination = position("a4a5/a7a6/h3e3", "a4a5/a7a6")
    val api = catalog(game ++ Json.obj("initialFen" -> destination.node.get.fen.value))
    for
      quoted <- api.quote(request(catalogId, false).get.gameId, Comments.empty)
      inserted <- api.insert(destination, request(catalogId, true).get.gameId)
    yield
      val expected =
        "Red - Black, 0-1, Cup, 2024, https://site.example/analysis?game=g%3A" + catalogId.drop(2)
      assertEquals(quoted.map(_._2.text.value), Some(expected))
      val (chapter, parent, branch) = inserted.get
      assertEquals(parent.value, "a4a5/a7a6/h3e3")
      assertEquals(branch.id.value, "h10g8")
      assertEquals(chapter.root.nodeAt(parent).get.children.first, Some(branch))
      assertEquals(chapter.root.mainlinePath.value, "a4a5/a7a6/h3e3/h10g8")
      val last = chapter.root.lastMainlineNode
      assertEquals(last.state.ply, 4)
      assertEquals(last.comments.findBy(Comment.Author.Site).map(_.text.value), Some(expected))

  test("catalog insertion defaults missing initial FEN and refuses a mismatched record or invalid move"):
    val root = position("", "")
    val id = request(catalogId, true).get.gameId
    for
      inserted <- catalog(game).insert(root, id)
      mismatch <- catalog(game ++ Json.obj("id" -> ("g:" + "0" * 32))).quote(id, Comments.empty)
      invalid <- catalog(game ++ Json.obj("moves" -> List("junk"))).insert(root, id)
      illegal <- catalog(game ++ Json.obj("moves" -> List("a4a7"))).insert(root, id)
    yield
      assertEquals(inserted.map(_._1.root.mainlinePath.value), Some("h3e3/h10g8"))
      assertEquals(mismatch, None)
      assertEquals(invalid, None)
      assertEquals(illegal, None)

  test("a catalog variation keeps the existing main line first"):
    val destination = position("a4a5/a7a6", "")
    catalog(game)
      .insert(destination, request(catalogId, true).get.gameId)
      .map: inserted =>
        val (chapter, parent, branch) = inserted.get
        assertEquals(parent, UciPath.root)
        assertEquals(branch.id.value, "h3e3")
        assertEquals(chapter.root.children.toList, destination.chapter.root.children.toList :+ branch)

  test("catalog insertion cannot extend a chapter past its path limit"):
    val loop = "b1c3/b10c8/c3b1/c8b10"
    val moves = List.fill(UciPath.maxDepth / 4)(loop).mkString("/")
    val full = position(moves, moves)
    catalog(game)
      .insert(full, request(catalogId, true).get.gameId)
      .map: result =>
        assertEquals(result, None)

  test("only the inserted subtree counts toward the chapter node limit"):
    // Five reversible lines, with one slot remaining in the chapter.
    val branches = List("a1a2", "b1c3", "h1g3", "b3c3", "h3g3").zipWithIndex.map: (out, index) =>
      val loop = s"$out/b10c8/${out.drop(2)}${out.take(2)}/c8b10"
      val moves = List.fill(UciPath.maxDepth / 4)(loop).mkString("/")
      val line = if index == 0 then moves.stripSuffix("/c8b10") else moves
      position(line, "").chapter.root.children.first.get
    val root = Root.default.copy(children = Branches(branches))
    assertEquals(root.children.countRecursive, Chapter.maxNodes - 1)
    val destination = Position(position("", "").chapter.copy(root = root), UciPath.root)
    val id = request(catalogId, true).get.gameId
    for
      tooMany <- catalog(game).insert(destination, id)
      exact <- catalog(game ++ Json.obj("moves" -> List("h3g3", "h10g8"))).insert(destination, id)
    yield
      assertEquals(tooMany, None)
      assertEquals(exact.map(_._2.value), Some("h3g3"))
      assertEquals(exact.map(_._1.root.children.countRecursive), Some(Chapter.maxNodes))

  test("catalog draws and empty starting FEN use the standard game and result"):
    val data = game ++ Json.obj("initialFen" -> "", "year" -> "", "winner" -> JsNull)
    val id = request(catalogId, true).get.gameId
    catalog(data)
      .insert(position("", ""), id)
      .map: inserted =>
        val last = inserted.get._1.root.lastMainlineNode
        val text = last.comments.findBy(Comment.Author.Site).get.text.value
        assert(text.startsWith("Red - Black, 1/2-1/2, Cup, "))

  test("local game insertion and quotes still use the local importer and game URL"):
    val native = XiangqiRules.game(Xiangqi.Position(moves = UciPath("a4a5/a7a6").computeIds)).toOption.get
    val local = lila.core.game
      .newGame(
        native,
        chess.ByColor(lila.core.game.Player(lila.core.id.GamePlayerId("abcd"), _, aiLevel = None)),
        rated = chess.Rated.No,
        source = lila.core.game.Source.Api,
        pgnImport = None
      )
      .withId(localId)
    val offers = local.drawOffers.add(chess.Black, chess.Ply(2))
    val api = ExplorerGameApi(
      id =>
        assertEquals(id, localId)
        fuccess(Some(local.copy(metadata = local.metadata.copy(drawOffers = offers))))
      ,
      pov => if pov.color.white then "Local red" else "Local black",
      site,
      endpoint,
      (_, _) => fail("Local games must not use the catalog")
    )
    val id = request(localId.value, true).get.gameId
    for
      quoted <- api.quote(id, Comments.empty)
      inserted <- api.insert(position("", ""), id)
    yield
      val title = "Local red - Local black, *, -, https://site.example/local001"
      assertEquals(quoted.map(_._2.text.value), Some(title))
      val (chapter, _, branch) = inserted.get
      assertEquals(chapter.root.mainlinePath.value, "a4a5/a7a6")
      val last = chapter.root.lastMainlineNode
      assertEquals(last.comments.value.map(_.text.value), List("black offers a draw", title))
      assertEquals(branch.mainline.last.comments, last.comments)
