package lila.openingTrainer

import scala.concurrent.{ Await, ExecutionContext }
import play.api.libs.json.Json

class TrainerTest extends munit.FunSuite:
  private given Executor = ExecutionContext.global
  private val sequence = "h3e3 h10g8 h1g3 i10h10 i1h1 b10c8 c4c5 g7g6 b1c3".split(" ").toVector
  private def trail(moves: Vector[String]): Trail =
    moves.foldLeft(Vector.empty[Ply])((p, m) => p :+ Position.play(Position.at(p), m))
  private val sample = sequence.indices
    .map(i => Position.key(Position.at(trail(sequence.take(i)))) -> Counts(Vector(sequence(i) -> 40)))
    .toMap
  private val lookup: Lookup = fen => fuccess(sample.getOrElse(Position.key(fen), Counts(Vector.empty)))
  private val trainer = Trainer(lookup)
  private val start = 1700000000000L
  private def act(w: Workbook, id: String, value: String = ""): Workbook =
    Await.result(trainer.act(w, id, value, start), 10.seconds).workbook
  private val guided = sequence.take(5)
  private def first = guided.indices
    .filter(_ % 2 == 0)
    .foldLeft(act(Workbook(), "start"))((w, i) => act(w, "move", sequence(i)))
  private def complete = act(act(first, "save"), "recall")

  test("guided draft, reload, immediate recall, assisted replay and independent intervals"):
    import Workbook.given
    val draft = first
    assertEquals(draft.screen, "save")
    assertEquals(draft.book.cards.size, 0)
    assertEquals(draft.path.map(_.move), guided)
    val saved = Json.parse(Json.stringify(Json.toJson(complete))).as[Workbook]
    assertEquals(saved.book.cards.size, 3)
    val retry = act(act(saved, "move", "c4c5"), "reveal")
    assertEquals(retry.session.get.assist, 2)
    val round = guided.indices.filter(_ % 2 == 0).foldLeft(retry)((w, i) => act(w, "move", sequence(i)))
    assertEquals(round.session.get.queue.size, 1)
    val result = act(round, "move", sequence.head)
    assertEquals(result.screen, "results")
    assertEquals(result.session.get.graded.size, 3)
    assertEquals(result.session.get.missed.size, 1)
    assertEquals(result.session.get.correct, 2)
    assertEquals(result.memory.values.map(_.reviews).sum, 3)
    assertEquals(Scheduling.pick(result, result.cards, "due", start).size, 0)
    assertEquals(Scheduling.pick(result, result.cards, "due", start + Scheduling.day).size, 1)
    assert(result.memory.values.forall(_.mastery > 0))
    val repeated = act(result, "repeat")
    assert(!repeated.session.get.tutorial)
    assertEquals(repeated.session.get.selected, result.session.get.selected)

  test("a longer in-progress guided draft can be saved without losing moves"):
    val draft = Workbook(guided = true, screen = "build", path = trail(sequence.take(8)))
    val resumed = act(draft, "view")
    assertEquals(resumed.screen, "save")
    assertEquals(resumed.path, draft.path)
    assertEquals(act(resumed, "save").book.cards.size, 4)

  test("backtracking and short saves preserve only chosen responses"):
    val draft = act(act(Workbook(), "start"), "move", sequence.head)
    assert(act(draft, "back").path.isEmpty)
    val saved = act(act(draft, "finish"), "save")
    assertEquals(saved.book.cards.size, 1)
    assertEquals(saved.book.cards.head.answer.move, "h3e3")

  test("Black begins with Red's move and new lines are shown before recall"):
    val black = act(act(complete, "book", "black"), "build")
    val line = act(act(black, "move", "h3e3"), "move", "b10c8")
    val saved = act(act(line, "finish"), "save")
    val practice = act(saved, "recall")
    assertEquals(practice.book.cards.size, 1)
    assertEquals(Position.side(practice.book.cards.head.fen), "black")
    val demo = act(practice, "move", "b10c8")
    assert(demo.memory.isEmpty)
    assertEquals(demo.session.get.queue.size, 1)
    assertEquals(act(demo, "move", "b10c8").screen, "results")

  test("one position and move share review history across transpositions and repertoires"):
    val a = trail(Vector("h3e3", "h10g8", "c4c5", "b10c8", "h1g3"))
    val b = trail(Vector("c4c5", "b10c8", "h3e3", "h10g8", "h1g3"))
    val r = Repertoire("red", "red").save(a).save(b)
    assertEquals(r.cards.count(_.answer.move == "h1g3"), 1)
    assertEquals(Workbook(books = Vector(r, r.copy(id = "other"))).cards.size, r.cards.size)
    assertEquals(OpeningIdeas(Position.root, "b3e3"), Some("central"))

  test("a transposition offers a save checkpoint without duplicating the shared reply"):
    val line = trail(Vector("h3e3", "h10g8", "c4c5", "b10c8", "h1g3"))
    val before = Repertoire("red", "red").save(line)
    val w = Workbook(
      books = Vector(before),
      guided = false,
      screen = "build",
      path = trail(Vector("c4c5", "b10c8", "h3e3"))
    )
    val joined = act(w, "move", "h10g8")
    assertEquals(joined.screen, "rejoin")
    assertEquals(act(joined, "continue").path, joined.path)
    assertEquals(act(joined, "save").book.cards.count(_.answer.move == "h1g3"), 1)

  test("known rare replies offer the coverage checkpoint and unsampled moves remain editable"):
    val t = Trainer(_ => fuccess(Counts(Vector("h10g8" -> 999, "b10c8" -> 1))))
    val startLine = Workbook(guided = false, screen = "build", path = trail(sequence.take(1)))
    def choose(move: String) = Await.result(t.act(startLine, "move", move, start), 10.seconds).workbook
    assertEquals(choose("b10c8").screen, "coverageReached")
    assertEquals(choose("a7a6").screen, "build")

  test("coverage uses conditional opponent frequency, global gaps and branch exclusions"):
    val b = Repertoire("red", "red").save(trail(sequence.take(3)))
    val second = Position.key(Position.at(trail(sequence.take(3))))
    val firstReply = Position.key(Position.at(trail(sequence.take(1))))
    val counts: Lookup = fen =>
      fuccess(Position.key(fen) match
        case `firstReply` => Counts(Vector("h10g8" -> 50, "b10c8" -> 50))
        case `second` => Counts(Vector("i10h10" -> 50, "b10c8" -> 50))
        case _ => Counts(Vector.empty))
    def gaps(book: Repertoire) = Await.result(Coverage.inspect(book, Vector.empty, counts), 10.seconds).gaps
    assertEquals(gaps(b).map(_.chance), Vector(.5, .25, .25))
    val filtered = b.copy(excluded = Set(firstReply + ":b10c8"))
    assertEquals(gaps(filtered).map(_.chance), Vector(.25, .25))

  test("a new guest merges into an existing account without removing the account's moves"):
    val saved = act(first, "save")
    val guest = saved.copy(
      folders = Map("red" -> Vector("Studies")),
      books = saved.books :+ Repertoire("custom", "red", folder = "Studies")
    )
    val account = Workbook(
      books = Vector(Repertoire("red", "red").save(trail(Vector("c4c5"))), Repertoire("black", "black")),
      guided = false,
      screen = "home"
    )
    val merged = account.merge(guest)
    assertEquals(merged.folders("red"), Vector("Studies"))
    assertEquals(merged.books.find(_.id == "custom").map(_.folder), Some("Studies"))
    assertEquals(merged.book.cards.size, 4)
    assertEquals(merged.merge(guest).book.cards.size, 4)

  test("finished game comparison finds the first unprepared response for the player's side"):
    val game = FinishedOpening("sample", "opponent", "red", Vector("h3e3", "b10c8", "c4c5"))
    val repertoire = complete.book
    assertEquals(game.departure(repertoire).map(_.answer.move), Some("c4c5"))
    assertEquals(game.departure(repertoire).get.path.map(_.move), Vector("h3e3", "b10c8"))
    assert(game.copy(moves = guided).departure(repertoire).isEmpty)
    assert(game.departure(repertoire.copy(side = "black")).isEmpty)

  test("whole-line lead-ins and paused feedback never award extra reviews"):
    val w = complete.copy(practicePath = "whole", feedbackMode = "always", guided = false, screen = "book")
    val practice = act(w, "review", "all")
    val shown = act(practice, "move", sequence.head)
    assertEquals(shown.screen, "lead")
    val prompt = act(shown, "move", sequence.head)
    assertEquals(prompt.screen, "review")
    assert(prompt.memory.isEmpty)
    val recall = act(complete.copy(feedbackMode = "always"), "move", sequence.head)
    assertEquals(recall.screen, "feedback")
    assertEquals(recall.memory.size, 1)
    assertEquals(act(recall, "advanceReview").memory, recall.memory)
    assertEquals(Scheduling.streak(recall, start + Scheduling.day), 1)
    assertEquals(Scheduling.streak(recall, start + 2 * Scheduling.day), 0)

  test("bulk generation can be paused, resumed and removed without losing manual answers"):
    val red = Repertoire("red", "red").save(trail(sequence.take(1)))
    val base = Workbook(books = Vector(red), active = red.id, screen = "book", guided = false)
    val running = act(act(base, "autofill"), "fillStep")
    val paused = act(running, "pause")
    val resumed = act(paused, "fillStep")
    val saved = act(resumed, "applyFill")
    assertEquals(saved.book.lines, red.lines)
    assertEquals(saved.book.cards.size, 5)
    val removed = act(act(act(saved, "settings"), "removeFill"), "removeFill")
    assertEquals(removed.book.lines, red.lines)
    assertEquals(removed.book.cards.size, 1)

  test("a master example starts at the matching board even after a different move order"):
    val model =
      ModelGame("Red – Black", "1–0", Position.root, Vector("c4c5", "b10c8", "h3e3", "h10g8", "h1g3"))
    val other = trail(Vector("h3e3", "h10g8", "c4c5", "b10c8"))
    assertEquals(model.at(Position.at(other)), Some(4))
    assertEquals(model.line(4).move, "h1g3")

  test("studio auto-saves own moves, adds alternatives, jumps path, and prunes branches safely"):
    val s1 = act(Workbook(), "studioPlay", "h3e3")
    assert(!s1.guided)
    assertEquals(s1.book.cards.map(_.answer.move), Vector("h3e3"))
    val s2 = act(act(s1, "studioPlay", "h10g8"), "studioPlay", "h1g3")
    assertEquals(s2.book.cards.size, 2)
    val backToRoot = act(s2, "setPath", "")
    assert(backToRoot.path.isEmpty)
    val withAlt = act(backToRoot, "studioAddMove", "c4c5")
    assert(withAlt.path.isEmpty)
    assertEquals(withAlt.book.cards.size, 3)
    val atMove2 = act(withAlt, "setPath", "h3e3 h10g8")
    val pruned = act(atMove2, "studioDeleteMove", "h1g3")
    assertEquals(pruned.book.cards.map(_.answer.move).sorted, Vector("c4c5", "h3e3"))

  test("studio folder and repertoire CRUD supports rename, move, keep-on-delete, and black starters"):
    val f1 = act(Workbook(), "studioCreateFolder", "red\nCannon Studies")
    assertEquals(f1.folders("red"), Vector("Cannon Studies"))
    val b1 = act(f1, "studioCreateBook", "red\nCannon Studies\nScreen Horse Defense")
    assertEquals(b1.book.name, "Screen Horse Defense")
    assertEquals(b1.book.folder, "Cannon Studies")
    val renamedFolder = act(b1, "studioRenameFolder", "red\nCannon Studies\nCentral Cannon System")
    assertEquals(renamedFolder.folders("red"), Vector("Central Cannon System"))
    assertEquals(renamedFolder.book.folder, "Central Cannon System")
    val renamedBook = act(renamedFolder, "studioRenameBook", s"${renamedFolder.active}\nRapid Chariot Prep")
    assertEquals(renamedBook.book.name, "Rapid Chariot Prep")
    val deletedKeep = act(renamedBook, "studioDeleteFolder", "red\nCentral Cannon System\nkeep")
    assert(!deletedKeep.folders.getOrElse("red", Vector.empty).contains("Central Cannon System"))
    assertEquals(deletedKeep.book.folder, "")
    val blackSide = act(deletedKeep, "selectSide", "black")
    assertEquals(blackSide.book.side, "black")
    val blackStarter = act(blackSide, "studioApplyStarter", "screen")
    assert(blackStarter.book.cards.nonEmpty)
    assert(blackStarter.book.cards.forall(c => Position.side(c.fen) == "black"))

  test("existing autofill drafts remain with their repertoire across a switch and reload"):
    import Workbook.given
    val red = act(Workbook(), "studioAutofill")
    val legacy = (Json.toJsObject(red) - "parkedFills").as[Workbook]
    val black = act(legacy, "selectSide", "black")
    assert(black.fill.isEmpty)
    val restored = act(Json.toJson(black).as[Workbook], "book", "red")
    assertEquals(restored.fill, red.fill.map(_.copy(running = false)))
    val applied = act(restored, "applyFill")
    assert(applied.book.generated.nonEmpty)
    assert(applied.books.find(_.side == "black").get.generated.isEmpty)
    assert(act(black, "studioDeleteBook", "red").parkedFills.isEmpty)

  test("practice a saved leaf and keep empty due and branch queues empty"):
    val root = act(act(Workbook(), "studioAddMove", "h3e3"), "studioAddMove", "c4c5")
    val card = root.book.cards.find(_.answer.move == "h3e3").get
    val leaf = act(root, "studioPractice", "move:h3e3\nline")
    assertEquals(leaf.session.get.selected, Vector(card.id))
    assertEquals(leaf.path, root.path)
    val scheduled = root.copy(memory = root.cards.map(_.id -> Scheduling.review(None, true, start)).toMap)
    assert(act(scheduled, "studioPractice", "global\ndue").session.isEmpty)
    assert(act(act(root, "setPath", "h3e3"), "studioPractice", "branch\nline").session.isEmpty)

  test("hint, reveal and retry count one missed recall without awarding first-try credit"):
    val prompted = act(complete, "hint")
    val id = prompted.session.get.queue.head
    assertEquals(prompted.session.get.missed, Set(id))
    val revealed = act(prompted, "reveal")
    val moved = act(revealed, "move", sequence.head)
    assertEquals(moved.session.get.correct, 0)
    assertEquals(moved.session.get.missed, Set(id))
    assertEquals(moved.session.get.queue.last, id)
    assertEquals(moved.memory(id).due, start + Scheduling.day)
    val result = act(act(act(moved, "move", sequence(2)), "move", sequence(4)), "move", sequence.head)
    assertEquals(result.session.get.correct, 2)
    assertEquals(result.memory(id), moved.memory(id))

  test("both saved move orders are discoverable and practice preserves the selected branch"):
    import Workbook.given
    val a = trail(Vector("h3e3", "h10g8", "c4c5", "b10c8", "h1g3"))
    val b = trail(Vector("c4c5", "b10c8", "h3e3", "h10g8", "h1g3"))
    val book = Repertoire("red", "red").save(a).save(b)
    assertEquals(book.otherOrders(b.init), Vector(a.init))
    assertEquals(book.otherOrders(a.init), Vector(b.init))
    val base = Workbook(books = Vector(book), guided = false, screen = "build", path = b.init)
    val reviews = Vector(
      act(base, "review", "line"),
      act(base, "studioPractice", "branch\nline"),
      act(base, "studioPractice", "move:h1g3\nline")
    )
    reviews.foreach: review =>
      val restored = Json.toJson(review).as[Workbook]
      assertEquals(restored.byId(restored.session.get.queue.head).path, b.init)
      assertEquals(restored.practicePath, "autoReplay")
    assertEquals(act(base, "practicePath", "individual").practicePath, "individual")

  test("a shared gap is counted once globally but navigates through each selected branch"):
    val a = trail(Vector("h3e3", "h10g8", "c4c5", "b10c8"))
    val b = trail(Vector("c4c5", "b10c8", "h3e3", "h10g8"))
    val book = Repertoire("red", "red").save(a.init).save(b.init)
    val rows = Vector(a, b)
      .flatMap(line => Vector(1, 3).map(i => Position.key(Position.at(line.take(i))) -> line(i).move))
      .toMap
    val counts: Lookup = fen => fuccess(Counts(Vector(rows(Position.key(fen)) -> 1)))
    val cov = Await.result(Coverage.inspect(book, Vector.empty, counts), 10.seconds)
    assertEquals(cov.gaps.map(_.chance), Vector(1d))
    val branches = cov.branches(Vector.empty)
    for line <- Vector(a, b) do
      val branch = branches(line.head.move)
      assertEquals(branch.answered, 1)
      assertEquals(branch.percent, 50)
      assertEquals(branch.gaps.map(_.path), Vector(line))
      assertEquals(branch.gaps.map(_.chance), Vector(.5))
    val trainer = Trainer(counts)
    val base = Workbook(books = Vector(book), guided = false, screen = "build")
    val opened = Await.result(trainer.act(base, "studioGap", "", start), 10.seconds).workbook
    assertEquals(opened.book, book)
    assertEquals(opened.path, cov.gaps.head.path)
