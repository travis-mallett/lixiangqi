package lila.openingTrainer

private[openingTrainer] final class Trainer(lookup: Lookup)(using Executor):
  private val guidedRedMoves = 3
  private def guidedComplete(w: Workbook) = w.guided && w.path.size >= 2 * guidedRedMoves - 1

  private def invalid(): Nothing = throw IllegalArgumentException("This action is unavailable here")
  private def own(w: Workbook) = Position.side(Position.at(w.path)) == w.book.side

  private def append(w: Workbook, move: String): Fu[Workbook] =
    require(w.path.size < 64, "Opening line is too long")
    val fen = Position.at(w.path)
    val ply = Position.play(fen, move)
    lookup(fen).map: counts =>
      w.copy(path = w.path :+ ply.copy(frequency = if own(w) then 1 else counts.fraction(move)), more = false)

  private def choose(w: Workbook, move: String): Fu[Workbook] =
    append(w, move).flatMap: after =>
      if !w.guided then
        val b = after.book
        val key = Position.key(Position.at(after.path))
        val joined =
          b.from.contains(key) && !b.allLines.exists(_.map(_.move).startsWith(after.path.map(_.move)))
        val chance = b.chance(after.path)
        val crossesGoal = chance > 0 && chance < 1d / b.goal && b.chance(w.path) >= 1d / b.goal
        val canSave = after.path.indices.exists(i => Position.side(Position.at(after.path.take(i))) == b.side)
        fuccess(if canSave && (joined || crossesGoal) then
          after.copy(screen = if joined then "rejoin" else "coverageReached")
        else after)
      else if guidedComplete(after) then fuccess(after.copy(screen = "save"))
      else
        lookup(Position.at(after.path)).flatMap: replies =>
          replies.moves.headOption match
            case None => fuccess(after.copy(screen = "save"))
            case Some((reply, _)) => append(after, reply)

  private def startReview(w: Workbook, ids: Vector[String], tutorial: Boolean = false): Workbook =
    val active = ids.filter(w.byId.contains)
    if active.isEmpty then w.copy(screen = "practice")
    else present(w.copy(screen = "review", session = Some(Session(active, active, tutorial = tutorial))))

  private def present(w: Workbook): Workbook =
    val s = w.session.get
    if s.queue.isEmpty then w.copy(screen = "results")
    else
      val card = w.byId(s.queue.head)
      val replay = !s.tutorial && (w.practicePath == "whole" || (w.practicePath == "once" && !s.led))
      val lead = if replay then
        card.path.indices
          .filter(i => Position.side(Position.at(card.path.take(i))) == Position.side(card.fen))
          .toVector
      else Vector.empty
      w.copy(
        screen = if lead.nonEmpty then "lead" else "review",
        session = Some(s.copy(lead = lead, led = s.led || lead.nonEmpty))
      )

  private def practice(w: Workbook, mode: String, now: Long): Workbook =
    val candidates = if w.screen == "home" then w.cards
    else if mode == "line" then w.book.cardsFrom(Position.key(Position.at(w.path)))
    else w.book.cards
    startReview(w, Scheduling.pick(w, candidates, mode, now))

  private def answer(w: Workbook, move: String, now: Long): Fu[Workbook] =
    val s = w.session.get
    val expected = w.byId(s.queue.head)
    require(Position.state(expected.fen).legalMoves.exists(_.value == move), "Illegal move")
    val repertoire = w.books
      .find(b => b.id == w.active && b.cards.exists(_.id == expected.id))
      .orElse(w.books.find(_.cards.exists(_.id == expected.id)))
      .get
    val alternatives = repertoire.cards.filter(_.position == expected.position)
    val accepted = alternatives.find(_.answer.move == move)
    if accepted.isEmpty then
      val demo = !s.tutorial && !w.memory.contains(expected.id) && !s.shown(expected.id)
      if demo then fuccess(w)
      else
        lookup(expected.fen).map: counts =>
          val recorded = counts.fraction(move) > 0
          val terminal = !repertoire.from.contains(Position.key(expected.answer.fen))
          if recorded && terminal && s.assist == 0 then w.copy(session = Some(s.copy(feedback = "alternate")))
          else
            w.copy(session =
              Some(
                s.copy(
                  mistakes = s.mistakes + 1,
                  assist = (s.assist + 1).min(2),
                  missed = s.missed + expected.id,
                  feedback = if recorded then "alternate" else "tryAgain"
                )
              )
            )
    else
      fuccess:
        val card = accepted.get
        // A saved alternative earns its own credit. The focused response remains available.
        if card.id != expected.id && (s.assist > 0 || s.graded(card.id)) then
          w.copy(session = Some(s.copy(assist = 2, feedback = "otherReply")))
        else
          val demo = !s.tutorial && !w.memory.contains(card.id) && !s.shown(card.id) && card.id == expected.id
          if demo then
            present(
              w.copy(session =
                Some(
                  s.copy(
                    queue = s.queue.tail :+ card.id,
                    shown = s.shown + card.id,
                    assist = 0,
                    feedback = ""
                  )
                )
              )
            )
          else
            val first = !s.graded(card.id)
            val good = !s.missed(card.id) && s.assist == 0
            val memory = if first then
              w.memory.updated(card.id, Scheduling.review(w.memory.get(card.id), good, now))
            else w.memory
            val remaining = s.queue.tail.filterNot(_ == card.id)
            val queue = if first && !good then remaining :+ card.id else remaining
            val updated = s.copy(
              selected = s.selected.map(id => if id == expected.id then card.id else id).distinct,
              queue = queue,
              graded = s.graded + card.id,
              missed = if good then s.missed else s.missed + card.id,
              assist = 0,
              feedback = "",
              successes = s.successes + 1,
              lastAnswer = card.id,
              lastAssisted = !good || !first
            )
            val done = w.copy(
              memory = memory,
              practiceDays = w.practiceDays + Math.floorDiv(now, Scheduling.day),
              session = Some(updated)
            )
            val pause = w.feedbackMode == "always" || (w.feedbackMode == "miss" && !good) ||
              (w.feedbackMode == "notes" && repertoire.notes.contains(card.position))
            if pause then done.copy(screen = "feedback") else present(done)

  private def finish(w: Workbook): Workbook =
    val before = w.book
    require(
      w.path.indices.exists(i => Position.side(Position.at(w.path.take(i))) == before.side),
      "Choose a move for your side first"
    )
    val saved = before.save(w.path)
    val updated = w.update(saved)
    if w.guided then updated.copy(screen = "intro", guided = false)
    else updated.copy(screen = "saved")

  private def extend(w: Workbook, steps: Int): Fu[Workbook] =
    if steps <= 0 || w.path.size >= 64 then fuccess(w)
    else
      val fen = Position.at(w.path)
      lookup(fen).flatMap: counts =>
        val saved = w.book.from.getOrElse(Position.key(fen), Vector.empty)
        val move = if own(w) && saved.nonEmpty then Some(saved.head.answer.move)
        else counts.moves.collectFirst { case (m, _) if !w.book.excluded(Position.key(fen) + ":" + m) => m }
        move match
          case None => fuccess(w)
          case Some(m) => append(w, m).flatMap(extend(_, steps - 1))

  def act(
      w: Workbook,
      action: String,
      value: String,
      now: Long,
      recent: Option[() => Fu[Vector[FinishedOpening]]] = None
  ): Fu[Workbook] =
    def sync(next: => Workbook) = fuccess(next)
    def in(screens: String*) = screens.contains(w.screen)
    action match
      // Keep every choice in a resumed draft even when the lesson has since shortened.
      case "view" if in("build") && guidedComplete(w) => sync(w.copy(screen = "save"))
      case "view" => sync(w)
      case "move" if in("lead") =>
        val s = w.session.get
        val card = w.byId(s.queue.head)
        if card.path(s.lead.head).move != value then sync(w)
        else
          sync(
            w.copy(
              screen = if s.lead.tail.isEmpty then "review" else "lead",
              session = Some(s.copy(lead = s.lead.tail))
            )
          )
      case "advanceReview" if in("feedback") => sync(present(w))
      case "inspectReview" if in("review") =>
        val s = w.session.get
        sync(
          w.copy(
            screen = "reviewDetails",
            session = Some(s.copy(assist = s.assist.max(1), missed = s.missed + s.queue.head))
          )
        )
      case "resumeReview" if in("reviewDetails") => sync(w.copy(screen = "review"))
      case "games" if in("home", "book") && recent.isDefined =>
        sync(w.copy(screen = "games", menuOrigin = w.screen))
      case "gameGap" if in("games") && recent.isDefined =>
        recent.get
          .apply()
          .flatMap: games =>
            val d = games.find(_.id == value).flatMap(_.departure(w.book)).getOrElse(invalid())
            d.path.foldLeft(sync(w.copy(screen = "build", path = Vector.empty, more = false)))((draft, ply) =>
              draft.flatMap(append(_, ply.move))
            )
      case "start" if in("welcome") => sync(w.copy(screen = "build", path = Vector.empty, guided = true))
      case "move" if in("build") => choose(w, value)
      case "move" if in("review") => answer(w, value, now)
      case "more" if in("build", "branches") => sync(w.copy(more = !w.more))
      case "stats" if in("build") => sync(w.copy(statistics = !w.statistics))
      case "back" if in("build", "save", "branches", "coverageReached", "rejoin") =>
        val steps = if w.guided && own(w) then 2 else 1
        sync(
          w.copy(
            path = w.path.dropRight(steps),
            screen = if in("branches") then "branches" else "build",
            more = false
          )
        )
      case "restart" if w.guided => sync(w.copy(path = Vector.empty, screen = "build", more = false))
      case "finish" if in("build") && w.path.nonEmpty => sync(w.copy(screen = "save"))
      case "save" if in("save", "rejoin", "coverageReached") => sync(finish(w))
      case "recall" if in("intro", "saved") =>
        val ownMoves = w.path.indices
          .map(i => Decision(w.path.take(i), w.path(i)))
          .filter(d => Position.side(d.fen) == w.book.side)
        sync(startReview(w, ownMoves.map(_.id).toVector.distinct, in("intro")))
      case "home" =>
        sync(
          w.copy(
            screen = if w.books.forall(_.allLines.isEmpty) then "welcome" else "home",
            guided = w.books.forall(_.allLines.isEmpty),
            path = Vector.empty,
            session = None
          )
        )
      case "book" if w.books.exists(_.id == value) =>
        sync(w.copy(active = value, screen = "book", guided = false, path = Vector.empty, session = None))
      case "build" if !w.guided => sync(w.copy(screen = "build", path = Vector.empty, more = false))
      case "continue" if in("saved", "save", "branches", "model", "rejoin", "coverageReached") =>
        sync(w.copy(screen = "build", more = false))
      case "model" if in("home", "build", "saved") => sync(w.copy(screen = "model", menuOrigin = w.screen))
      case "returnMenu" if in("model", "games", "practice") =>
        sync(w.copy(screen = w.menuOrigin))
      case "gap" if !w.guided =>
        Coverage
          .inspect(w.book, if value == "local" then w.path else Vector.empty, lookup)
          .map: coverage =>
            coverage.gaps.headOption.fold(w.copy(screen = "book"))(g =>
              w.copy(path = g.path, screen = "build", more = false)
            )
      case "practice" if !w.guided =>
        val active = if in("home") && w.book.cards.isEmpty then
          w.books.find(_.cards.nonEmpty).fold(w.active)(_.id)
        else w.active
        sync(w.copy(active = active, screen = "practice", menuOrigin = if in("home") then "home" else "book"))
      case "review" if Set("daily", "due", "early", "all", "line", "weak")(value) && !w.guided =>
        sync(practice(w, value, now))
      case "hint" | "reveal" if in("review") =>
        val s = w.session.get
        sync(
          w.copy(session =
            Some(s.copy(assist = if action == "hint" then 1 else 2, missed = s.missed + s.queue.head))
          )
        )
      case "repeat" if in("results") => sync(startReview(w, w.session.get.selected))
      case "bonus" if in("results") =>
        val card = w.byId(w.session.get.selected.last)
        val line = card.path :+ card.answer
        val b = w.books.find(b => b.cards.exists(_.id == card.id)).get
        lookup(Position.at(line)).map: counts =>
          val known = b.from.getOrElse(Position.key(Position.at(line)), Vector.empty).map(_.answer.move).toSet
          counts.moves
            .find((m, _) => !known(m))
            .fold(w.copy(screen = "bonusEmpty")): (move, _) =>
              w.copy(active = b.id, screen = "bonus", path = line :+ Position.play(Position.at(line), move))
      case "move" if in("bonus") =>
        val played = Position.play(Position.at(w.path), value)
        sync(w.copy(screen = "bonusPlayed", path = w.path :+ played))
      case "results" if in("bonus", "bonusPlayed", "bonusEmpty") => sync(w.copy(screen = "results"))
      case "branches" if !w.guided => sync(w.copy(screen = "branches", path = Vector.empty))
      case "branch" if in("branches") =>
        val child = w.book.from
          .getOrElse(Position.key(Position.at(w.path)), Vector.empty)
          .find(_.answer.move == value)
          .getOrElse(invalid())
        require(w.path.size < 64)
        sync(w.copy(path = w.path :+ child.answer, more = false))
      case "note" if in("build", "saved") =>
        require(value.length <= 1500)
        val key = Position.key(Position.at(w.path))
        sync(w.update(w.book.copy(notes = if value.trim.isEmpty then w.book.notes - key
        else w.book.notes.updated(key, value.trim))))
      case "exclude" if in("build") && !own(w) && !w.guided =>
        require(Position.state(Position.at(w.path)).legalMoves.exists(_.value == value))
        val k = Position.key(Position.at(w.path)) + ":" + value
        sync(w.update(w.book.copy(excluded = if w.book.excluded(k) then w.book.excluded - k
        else w.book.excluded + k)))
      case "settings" if !w.guided => sync(w.copy(screen = "settings"))
      case "practicePath" if in("settings") && Set("individual", "whole", "once")(value) =>
        sync(w.copy(practicePath = value))
      case "feedbackMode" if in("settings") && Set("auto", "always", "miss", "notes")(value) =>
        sync(w.copy(feedbackMode = value))
      case "toggleAnswer" if in("build") && own(w) && !w.guided =>
        val k = Position.key(Position.at(w.path)) + ":" + value
        require(w.book.moves.exists(_.id == k))
        sync(
          w.update(w.book.copy(paused = if w.book.paused(k) then w.book.paused - k else w.book.paused + k))
        )
      case "goal" if in("settings") =>
        val g = value.toIntOption.filter(n => Set(50, 100, 150, 300, 500)(n)).getOrElse(invalid())
        sync(w.update(w.book.copy(goal = g)))
      case "dailyGoal" if in("settings") =>
        sync(w.copy(dailyGoal = value.toIntOption.filter(n => Set(10, 20, 50)(n)).getOrElse(invalid())))
      case "gapsIntro" if in("results") && w.session.exists(_.tutorial) => sync(w.copy(screen = "gapsIntro"))
      case "addFolder" if in("home") && Set("red", "black")(value) =>
        sync(w.copy(screen = if value == "red" then "folderRed" else "folderBlack"))
      case "createFolder" if in("folderRed", "folderBlack") =>
        val side = if in("folderRed") then "red" else "black"
        val name = value.trim
        val existing = w.folders.getOrElse(side, Vector.empty)
        require(name.nonEmpty && name.length <= 80)
        sync(w.copy(screen = "home", folders = w.folders.updated(side, (existing :+ name).distinct)))
      case "toggleFolder" if in("home") =>
        require(
          Vector("red", "black").exists(side =>
            ("" +: w.folders.getOrElse(side, Vector.empty)).exists(name => side + ":" + name == value)
          )
        )
        val collapsed = w.collapsedFolders
        sync(w.copy(collapsedFolders = if collapsed(value) then collapsed - value else collapsed + value))
      case "pickFolder" if in("createRed", "createBlack", "settings") =>
        val side = if in("settings") then w.book.side else if in("createRed") then "red" else "black"
        require(value.isEmpty || w.folders.getOrElse(side, Vector.empty).contains(value))
        if in("settings") then sync(w.update(w.book.copy(folder = value)))
        else sync(w.copy(draftFolder = value))
      case "addBook" if in("home") =>
        val (side, folder) = if value.isEmpty then ("red", "")
        else
          val parts = value.split(":", 2)
          require(parts.length == 2 && Set("red", "black")(parts(0)))
          require(parts(1).isEmpty || w.folders.getOrElse(parts(0), Vector.empty).contains(parts(1)))
          (parts(0), parts(1))
        sync(w.copy(screen = if side == "red" then "createRed" else "createBlack", draftFolder = folder))
      case "chooseSide" if in("createRed", "createBlack") && Set("red", "black")(value) =>
        sync(w.copy(screen = if value == "red" then "createRed" else "createBlack", draftFolder = ""))
      case "createBook" if in("createRed", "createBlack") =>
        require(value.trim.length <= 80)
        val b = Repertoire(
          java.util.UUID.randomUUID().toString,
          if in("createRed") then "red" else "black",
          value.trim,
          folder = w.draftFolder
        )
        sync(w.copy(books = w.books :+ b, active = b.id, screen = "book", path = Vector.empty))
      case "new" if in("home", "book") && Set("red", "black")(value) =>
        val b = Repertoire(java.util.UUID.randomUUID().toString, value)
        sync(w.copy(books = w.books :+ b, active = b.id, screen = "rename", path = Vector.empty))
      case "rename" if in("rename", "settings") =>
        require(value.trim.nonEmpty && value.trim.length <= 80)
        sync(w.update(w.book.copy(name = value.trim)).copy(screen = "book"))
      case "library" if !w.guided => sync(w.copy(screen = "library", path = Vector.empty))
      case "preview" if in("library") && OpeningIdeas.starters.exists(_._1 == value) =>
        append(w.copy(path = Vector.empty), value)
          .flatMap(extend(_, if w.book.side == "red" then 8 else 9))
          .map(_.copy(screen = "preview"))
      case "copy" if in("preview") => sync(finish(w))
      case "autofill" if in("book", "build", "saved") && !w.guided =>
        sync(w.copy(screen = "fill", fill = Some(Fill(Vector(w.path), Vector.empty, Set.empty, 0))))
      case "fillStep" if in("fill") =>
        Autofill.batch(w.book, w.fill.get.copy(running = true), lookup).map(f => w.copy(fill = Some(f)))
      case "pause" if in("fill") => sync(w.copy(fill = w.fill.map(_.copy(running = false))))
      case "applyFill" if in("fill") =>
        val drafts = w.fill.get.drafts
        sync(
          w.update(w.book.copy(generated = (w.book.generated ++ drafts).distinct))
            .copy(screen = "book", fill = None)
        )
      case "discardFill" if in("fill") => sync(w.copy(screen = "book", fill = None))
      case "removeFill" if in("settings") => sync(w.copy(screen = "removeFill"))
      case "removeFill" if in("removeFill") =>
        sync(w.update(w.book.copy(generated = Vector.empty)).copy(screen = "book"))
      case _ => invalid()
