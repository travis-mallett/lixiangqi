package controllers

import lila.bookmark.{ Bookmark, Preview, Target }
import play.api.libs.json.Json

class BookmarkCommandTest extends munit.FunSuite:
  import Bookmarks.{ *, given }

  test("web and mobile payloads have identical defaults and cannot select an owner"):
    val save = Json.obj(
      "action" -> "save",
      "user" -> "bob",
      "target" -> Json.obj("kind" -> "game", "ref" -> "abcdefgh")
    )
    assertEquals(save.as[Command], Command("save", Some(Target("game", "abcdefgh"))))
    val page = Json.obj("action" -> "list", "type" -> "puzzle", "kids" -> true).as[Command]
    assert(page.valid && page.kids && page.kind == "puzzle" && page.page == 1 && page.sort == "date")
    assert(!page.copy(page = 0).valid)
    assert(!page.copy(ids = List.fill(101)("x")).valid)
    assert(!page.copy(notes = Some("x" * 4001)).valid)
    assert(!page.copy(q = "x\u0000").valid)

  test("an unavailable source keeps private notes but never discloses its title, URL or board"):
    val target = Target("position", "abcdefgh", Some("private-fen"), Some("xiangqi"), Some("study"))
    val date = java.time.Instant.ofEpochMilli(1700000000000L)
    val b = Bookmark("key", target, "my label", "my note", List("private folder"), date, date)
    val json = item(b, None, false)
    assertEquals((json \ "target").as[Target], Target("position", ""))
    assertEquals((json \ "notes").as[String], "my note")
    assertEquals((json \ "name").as[String], "my label")
    assert((json \ "url").isEmpty && (json \ "fen").isEmpty && (json \ "sourceUrl").isEmpty)
    assertEquals((json \ "title").as[String], "")
    val preview = Preview("Puzzle", "/training/xg001", Some("initial"), Some("xiangqi"))
    val kid = item(b.copy(target = Target("puzzle", "xg001")), Some(preview), true)
    assertEquals((kid \ "folders").as[List[String]], Nil)
    assertEquals((kid \ "name").as[String], "")
    assertEquals((kid \ "notes").as[String], "")
    assertEquals((kid \ "fen").as[String], "initial")
    assertEquals((kid \ "url").as[String], "/training/xg001")
    assert((kid \ "sourceUrl").isEmpty)
