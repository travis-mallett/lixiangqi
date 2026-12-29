package lila.bookmark

import reactivemongo.api.AsyncDriver
import scala.concurrent.Await
import lila.core.config.CollName
import lila.db.dsl.{ *, given }

class LibraryTest extends munit.FunSuite:
  private val alice = UserId("alice")
  private val bob = UserId("bob")
  private val game = Target("game", "abcd1234")

  test("game identity and date survive unchanged without a rewrite"):
    val date = java.time.Instant.ofEpochMilli(1729000000000L)
    val id = "abcd1234alice"
    val row = $doc("_id" -> id, "g" -> game.ref, "u" -> alice, "d" -> date)
    assertEquals(game.id(alice), id)
    assertEquals(Bookmark.read(row), Bookmark(id, game, "", "", Nil, date, date))
    assertEquals(Bookmark.read(Bookmark.document(alice, game, "Game", date)), Bookmark.read(row))

  test("position identity includes turn, rules, source and owner"):
    val t = Target("position", game.ref, Some("fen w"), Some("xiangqi"), Some("game"), Some(2))
    val different = List(
      t.copy(fen = Some("fen b")),
      t.copy(variant = Some("janggi")),
      t.copy(ply = Some(4)),
      t.copy(ref = "1234abcd"),
      t.copy(source = Some("pro"))
    )
    assertEquals((t :: different).map(_.id(alice)).distinct.size, different.size + 1)
    assertNotEquals(t.id(alice), t.id(bob))
    val doc = Bookmark.document(alice, t, "Position", nowInstant)
    assertEquals(Bookmark.read(doc).target, t)
    assert(!doc.contains("g"))

  test("only live spectators are blocked, with one lookup per page"):
    given Executor = scala.concurrent.ExecutionContext.global
    val carol = UserId("carol")
    val visibility = new GameVisibility((players, viewer) =>
      assertEquals(viewer, alice)
      assertEquals(players.toList, List(bob, carol))
      fuccess(Set(bob))
    )
    val own = List(alice, bob)
    val blocked = List(bob, carol)
    val visible = List(carol)
    val page = List(own, blocked, visible, Nil)
    val filtered = Await.result(visibility.filter(alice, page)(identity), 5.seconds)
    assertEquals(filtered, List(own, visible, Nil))

  test("owner isolation, duplicate saves, legacy games, folder lifecycle, search and stale undo"):
    val uri = sys.env.get("LIXIANGQI_BOOKMARK_TEST_URI")
    assume(uri.isDefined)
    given Executor = scala.concurrent.ExecutionContext.global
    def run[A](f: Fu[A]): A = Await.result(f, 15.seconds)
    val driver = new AsyncDriver()
    val name = "bookmark_test_" + java.util.UUID.randomUUID.toString.replace("-", "")
    val db = lila.db.Db("bookmark-test", uri.get.stripSuffix("/") + "/" + name, driver)
    val coll = db(CollName("bookmark"))
    val store = Library(coll, db(CollName("bookmark_folder")), "game5")
    val puzzle = Target("puzzle", "xg001")
    val chapter = Target("chapter", "12345678/abcdefgh")
    val all = Selection("", "", "", "date", 1)
    def page(filter: Selection = all, kids: Boolean = false) = run(store.page(alice, filter, kids))
    try
      val date = java.time.Instant.ofEpochMilli(1729000000000L)
      run(coll.insert.one($doc("_id" -> game.id(alice), "u" -> alice, "g" -> game.ref, "d" -> date)))
      run(
        db(CollName("game5")).insert.one(
          $doc("_id" -> game.ref, "xg" -> $doc("states" -> List($doc("variant" -> "xiangqi"))))
        )
      )
      assert(!run(store.insert(alice, game, "Repeated")))
      assertEquals(
        run(Future.sequence(List.fill(6)(store.insert(alice, puzzle, "Puzzle")))).count(identity),
        1
      )
      assert(run(store.insert(alice, chapter, "Chapter")))
      assertEquals(run(coll.countSel(Library.games(alice))), 1)
      assertEquals(page().total, 3)
      assertEquals(page(kids = true).total, 2)
      assertEquals(page(all.copy(kind = "study")).items.map(_.target), List(chapter))
      assertEquals(page(all.copy(kind = "game")).items.map(_.savedAt), List(date))
      assertEquals(run(store.saved(bob, List(game, puzzle))), Set.empty[String])
      val ids = List(puzzle.id(alice), game.id(alice))
      assert(run(store.putFolder(alice, Folder("a", "Openings", "Early"), true)))
      assert(run(store.putFolder(alice, Folder("b", "Tactics", ""), true)))
      assert(run(store.putFolder(alice, Folder("b", "Forks", "Double attack"), false)))
      assertEquals(run(store.folders(alice)).last.name, "Forks")
      assertEquals(run(store.folders(bob)), Nil)
      assert(!run(store.assign(bob, ids, List("a"), false)))
      assert(run(store.assign(alice, ids, List("a", "b"), false)))
      assert(run(store.assign(alice, ids, List("a"), false)))
      assertEquals(page().counts, Map("a" -> 2, "b" -> 2, "unfiled" -> 1))
      assertEquals(page(all.copy(folder = "a")).total, 2)
      assert(!run(store.edit(bob, ids.head, "Other", "", Nil, None)))
      assert(!run(store.edit(alice, ids.head, "Bad", "", List("unknown"), None)))
      assert(run(store.edit(alice, ids.head, "Alpha", "Rook [C+]", List("a", "b"), None)))
      assertEquals(page(all.copy(q = "[c+]")).items.map(_.target), List(puzzle))
      assertEquals(page(all.copy(q = ".*")).total, 0)
      assertEquals(page(all.copy(sort = "name")).items.map(_.name).filter(_.nonEmpty), List("Alpha"))
      assertEquals(page(all.copy(sort = "edited")).items.head.target, puzzle)
      run(store.deleteFolder(alice, "a"))
      assertEquals(page(all.copy(folder = "b")).total, 2)
      assert(run(store.assign(alice, ids, List("b"), true)))
      assertEquals(page(all.copy(folder = "unfiled")).total, 3)
      assertEquals(run(store.lookup(alice, List(puzzle)))(ids.head).notes, "Rook [C+]")
      assertEquals(run(store.remove(alice, ids.head, Some(0L))), None)
      assertEquals(run(store.remove(bob, ids.head, None)), None)
      assertEquals(
        run(Future.sequence(List.fill(5)(store.remove(alice, ids.head, None)))).count(_.isDefined),
        1
      )
      var decremented = List.empty[GameId]
      def decrement(id: GameId): Funit =
        decremented = id :: decremented
        funit
      run(store.erase(alice, decrement))
      run(store.erase(alice, decrement))
      assertEquals(decremented, List(GameId(game.ref)))
      assertEquals(page().all, 0)
      assertEquals(run(store.folders(alice)), Nil)
    finally
      try run(coll.db.drop())
      finally run(driver.close())
