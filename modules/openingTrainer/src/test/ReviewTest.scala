package lila.openingTrainer

import play.api.libs.json.Json
import scala.concurrent.{ Await, ExecutionContext }

class ReviewTest extends munit.FunSuite:
  private given Executor = ExecutionContext.global
  private val now = 1700000000000L
  private val cannon = "h3e3"
  private val soldier = "c4c5"
  private val trainer = Trainer(_ => fuccess(Counts(Vector.empty)))

  private def run(w: Workbook, action: String, value: String = "") =
    Await.result(trainer.act(w, action, value, now), 10.seconds)
  private def act(w: Workbook, action: String, value: String = "") = run(w, action, value).workbook
  private def move(w: Workbook, value: String, outcome: MoveOutcome = MoveOutcome.accepted) =
    val result = run(w, "move", value)
    assertEquals(result.outcome, Some(outcome))
    result.workbook
  private def reload(w: Workbook) =
    import Workbook.given
    val loaded = run(Json.toJson(w).as[Workbook], "view")
    assertEquals(loaded.outcome, None)
    loaded.workbook
  private def build(w: Workbook, moves: String): Workbook =
    moves.split(" ").foldLeft(act(w, "setPath"))((curr, m) => act(curr, "studioPlay", m))
  private def learned(w: Workbook): Workbook =
    w.copy(memory = w.cards.map(_.id -> Scheduling.review(None, true, now - 7 * Scheduling.day)).toMap)
  private def two = act(act(Workbook(), "studioAddMove", cannon), "studioAddMove", soldier)
  private def start(w: Workbook, scope: String = "red\nall") = act(w, "studioPractice", scope)
  private def queue(w: Workbook) = w.session.get.queue.map(id => w.byId(id).answer.move)

  test("teaching one answer never grades a sibling, even when it is in the queue"):
    val initial = start(two)
    val demo = act(act(initial, "inspectReview"), "resumeReview")
    assertEquals(act(demo, "hint"), initial)
    val other = move(demo, soldier, MoveOutcome.retry)
    assertEquals(queue(other), Vector(cannon, soldier))
    assert(other.memory.isEmpty && other.session.get.missed.isEmpty)
    val recall = move(move(other, cannon), soldier)
    assert(recall.memory.isEmpty && !Review(recall).demonstration)
    assertEquals(Review(recall).replies.size, 2)
    assertEquals(move(move(recall, soldier), cannon).session.get.correct, 2)

  test("reviewing both replies in either order survives resume and repeat without false lapses"):
    val saved = learned(two)
    for
      scope <- Vector("global\nall", "global\ndue", "red\nall", "branch\nline", "mobile")
      first <- Vector(cannon, soldier)
    do
      val second = if first == cannon then soldier else cannon
      val review = if scope == "mobile" then act(saved, "review", "all") else start(saved, scope)
      val accepted = reload(move(review, first))
      val again = move(accepted, first, MoveOutcome.retry)
      assertEquals(queue(again), Vector(second))
      assertEquals(again.memory, accepted.memory)
      assertEquals(again.session.get, accepted.session.get.copy(feedback = "repeatedReply"))
      assertEquals(Review(again).played.map(_.answer.move), Vector(first))
      val done = move(reload(again), second)
      assertEquals(done.screen, "results")
      assertEquals(done.session.get.correct, 2)
      assertEquals(done.session.get.selected.size, 2)
      assert(done.memory.values.forall(m => m.reviews == 2 && m.lapses == 0 && m.due > now + Scheduling.day))
      assertEquals(queue(act(done, "repeat")), Vector(cannon, soldier))

  test("daily and early slots credit the recalled move only, leaving the other due"):
    val saved = learned(two)
    for scope <- Vector("global\ndaily", "global\nearly") do
      val review = reload(start(saved, scope))
      assertEquals(queue(review), Vector(cannon))
      val done = move(review, soldier)
      assertEquals(done.screen, "results")
      assertEquals(done.session.get.correct, 1)
      assertEquals(queue(act(done, "repeat")), Vector(soldier))
      assertEquals(queue(start(done, "global\ndue")), Vector(cannon))

  test("a prepared reply outside the due list earns its own credit and leaves the due reply pending"):
    val saved = learned(two)
    val other = saved.cards.find(_.answer.move == soldier).get
    val book = saved.copy(memory = saved.memory.updated(other.id, Scheduling.review(None, true, now)))
    val review = start(book, "red\ndue")
    assertEquals(queue(review), Vector(cannon))
    val next = move(review, soldier)
    assertEquals(queue(next), Vector(cannon))
    assertEquals(move(next, cannon).session.get.correct, 2)

  test("the same prepared move against two opponent continuations only counts once"):
    val book = learned(build(build(Workbook(), "h3e3 h10g8 h1g3"), "h3e3 b10c8 b1c3"))
    val review = start(book)
    assertEquals(Review(review).replies.size, 1)
    assertEquals(queue(move(review, cannon)), Vector("h1g3", "b1c3"))

  test("saved sessions from before reply selection still load"):
    import Workbook.given
    val saved = start(learned(two))
    val old = Json.toJsObject(saved.session.get) - "additionalBooks" - "focused" - "onePerPosition"
    val resumed = (Json.toJsObject(saved) ++ Json.obj("session" -> old)).as[Workbook]
    assertEquals(move(move(resumed, soldier), cannon).session.get.correct, 2)

  test("the chosen continuation comes next and both lines remain reviewable"):
    val book = learned(build(build(Workbook(), "h3e3 h10g8 h1g3"), "c4c5 b10c8 b1c3"))
    val other = move(start(book), soldier)
    assertEquals(queue(other), Vector("b1c3", cannon, "h1g3"))
    assertEquals(Review(other).expected.path.map(_.move), Vector(soldier, "b10c8"))
    val rootAgain = move(other, "b1c3")
    val duplicate = move(rootAgain, soldier, MoveOutcome.retry)
    assertEquals(duplicate.session.get.assist, 0)
    val done = move(move(duplicate, cannon), "h1g3")
    assertEquals(done.session.get.correct, 4)

  test("Black can recall either reply after Red's lead-in and a focused move stays focused"):
    val black = act(Workbook(), "selectSide", "black")
    val built = build(build(black, "h3e3 h10g8"), "h3e3 b10c8")
    val book = learned(act(built, "setPath", cannon))
    val review = start(book, "branch\nline")
    assertEquals(move(move(review, "b10c8"), "h10g8").session.get.correct, 2)
    val focused = reload(start(book, "move:h10g8\nline"))
    assert(Review(focused).focused)
    val redirect = move(focused, "b10c8", MoveOutcome.retry)
    assertEquals(queue(redirect), Vector("h10g8"))
    assertEquals(redirect.memory, book.memory)
    assertEquals(redirect.session.get.assist, 0)
    assert(Review(act(move(redirect, "h10g8"), "repeat")).focused)

  test("a transposed branch accepts both replies without changing its lead-in"):
    val a = "h3e3 h10g8 c4c5 b10c8"
    val b = "c4c5 b10c8 h3e3 h10g8"
    val book = learned(build(build(Workbook(), a + " h1g3"), b + " b1c3"))
    val branch = start(act(book, "setPath", b), "branch\nline")
    val other = reload(move(branch, "b1c3"))
    assertEquals(Review(other).expected.path.map(_.move).mkString(" "), b)
    assertEquals(move(other, "h1g3").session.get.correct, 2)

  test("mixed sessions recognize replies across included books only"):
    def create(w: Workbook, name: String, reply: String) =
      act(act(w, "studioCreateBook", "red\n\n" + name), "studioAddMove", reply)
    val both = create(act(Workbook(), "studioAddMove", cannon), "Soldier", soldier)
    val third = create(both, "Horse", "h1g3")
    val all = learned(third.update(third.book.copy(folder = "Other")))
    val global = start(all, "global\ndaily")
    assertEquals(Review(global).replies.size, 3)
    assertEquals(move(global, soldier).session.get.correct, 1)
    val folder = reload(start(all, "folder:red:\nall"))
    assertEquals(Review(folder).replies.size, 2)
    assertEquals(move(move(folder, soldier), cannon).session.get.correct, 2)
    assertEquals(move(folder, "h1g3", MoveOutcome.incorrect).session.get.missed.size, 1)
    assertEquals(move(start(all), soldier, MoveOutcome.incorrect).session.get.missed.size, 1)
    val paused = act(learned(two), "toggleAnswer", soldier)
    assertEquals(move(start(paused), soldier, MoveOutcome.incorrect).session.get.missed.size, 1)

  test("hints and real mistakes lock one reply and leave one retry with one lapse"):
    val saved = learned(two)
    val review = start(saved)
    for missed <- Vector(
        act(review, "hint"),
        act(act(review, "inspectReview"), "resumeReview"),
        act(review, "reveal"),
        move(review, "h1g3", MoveOutcome.incorrect)
      )
    do
      val other = move(missed, soldier, MoveOutcome.retry)
      assertEquals(other.session.get.assist, missed.session.get.assist)
      assertEquals(other.session.get.missed, missed.session.get.missed)
      val fixed = move(other, cannon)
      assertEquals(queue(fixed), Vector(soldier, cannon))
      val retry = move(fixed, soldier)
      assert(Review(retry).retry)
      val done = move(move(retry, soldier, MoveOutcome.retry), cannon)
      assertEquals(done.session.get.correct, 1)
      assertEquals(done.memory, retry.memory)
      val failed = done.memory(Review(review).expected.id)
      assertEquals(failed.lapses, 1)
      assertEquals(failed.due, now + Scheduling.day)
      assertEquals(failed.reviews, 2)
