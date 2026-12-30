package lila.timeline

import lila.core.timeline.Follow

final class EntryApiTest extends munit.FunSuite:
  given Executor = scala.concurrent.ExecutionContext.global

  private val rows = Vector.tabulate(21)(i => Entry.make(Follow(UserId("alice"), UserId(s"player$i"))))

  test("privacy filters only the current window and keeps its continuation"):
    EntryApi
      .mobilePage(rows, 1) { window =>
        assertEquals(window, rows.take(20))
        fuccess(window.tail)
      }
      .map: result =>
        assertEquals(result.entries, rows.slice(1, 20))
        assertEquals(result.nextPage, Some(2))

  test("an empty visible page can continue, but the last window and page cap cannot"):
    def hidden(window: Vector[Entry]) = fuccess(window.take(0))
    for
      empty <- EntryApi.mobilePage(rows, 2)(hidden)
      last <- EntryApi.mobilePage(rows.take(20), 3)(hidden)
      capped <- EntryApi.mobilePage(rows, 50)(hidden)
    yield
      assert(empty.entries.isEmpty)
      assertEquals(empty.nextPage, Some(3))
      assertEquals(last.nextPage, None)
      assertEquals(capped.nextPage, None)
