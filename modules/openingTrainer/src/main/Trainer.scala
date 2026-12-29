package lila.openingTrainer

private[openingTrainer] final class Trainer(lookup: Lookup)(using Executor):
  private val guidedRedMoves = 3
  private def guidedComplete(w: Workbook) = w.guided && w.path.size >= 2 * guidedRedMoves - 1

  private def invalid(): Nothing = throw IllegalArgumentException("This action is unavailable here")
  private def own(w: Workbook) = Position.side(Position.at(w.path)) == w.book.side
  private def studioBase(w: Workbook) = w.copy(guided = false, session = None, model = None)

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

  private def startReview(
      w: Workbook,
      ids: Vector[String],
      tutorial: Boolean = false,
      branch: Trail,
      books: Vector[Repertoire] = Vector.empty,
      focused: Set[String] = Set.empty,
      onePerPosition: Boolean = false
  ): Workbook =
    val active = ids.filter(w.byId.contains)
    if active.isEmpty then w.copy(screen = "practice")
    else
      present(
        w.copy(
          screen = "review",
          session = Some(
            Session(
              active,
              active,
              tutorial = tutorial,
              branch = branch,
              bookId = books.headOption.getOrElse(w.book).id,
              additionalBooks = books.drop(1).map(_.id).toSet,
              focused = focused,
              onePerPosition = onePerPosition
            )
          )
        )
      )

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
    startReview(
      w,
      Scheduling.pick(w, candidates, mode, now),
      branch = if mode == "line" then w.path else Vector.empty,
      books = if w.screen == "home" then w.books else Vector(w.book),
      onePerPosition = Scheduling.onePerPosition(mode)
    )

  private def answer(w: Workbook, move: String, now: Long): Fu[TrainerResult] =
    val question = Review(w)
    val s = question.session
    val expected = question.expected
    require(Position.state(expected.fen).legalMoves.exists(_.value == move), "Illegal move")
    def respond(next: Session, outcome: MoveOutcome) =
      TrainerResult(w.copy(session = Some(next)), Some(outcome))
    def redirect(feedback: String) =
      fuccess(respond(s.copy(feedback = feedback), MoveOutcome.retry))

    question.replies.find(_.answer.move == move) match
      case None if question.demonstration => fuccess(TrainerResult(w, Some(MoveOutcome.retry)))
      case None =>
        lookup(expected.fen).map: counts =>
          val recorded = counts.fraction(move) > 0
          if recorded && question.terminal && s.assist == 0 then
            respond(s.copy(feedback = "alternate"), MoveOutcome.retry)
          else
            respond(
              s.copy(
                assist = (s.assist + 1).min(2),
                missed = s.missed + expected.id,
                feedback = if recorded then "alternate" else "tryAgain"
              ),
              MoveOutcome.incorrect
            )
      case Some(card) if card.id != expected.id && question.locked => redirect("otherReply")
      case Some(card) if card.id != expected.id && s.graded(card.id) => redirect("repeatedReply")
      case Some(card) if question.demonstration =>
        val next =
          s.copy(queue = s.queue.tail :+ card.id, shown = s.shown + card.id, assist = 0, feedback = "")
        fuccess(TrainerResult(present(w.copy(session = Some(next))), Some(MoveOutcome.accepted)))
      case Some(reply) =>
        val card = w.byId(reply.id)
        val first = !s.graded(card.id)
        val good = !s.missed(card.id) && s.assist == 0
        val memory = if first then
          w.memory.updated(card.id, Scheduling.review(w.memory.get(card.id), good, now))
        else w.memory
        val done = w.copy(
          memory = memory,
          practiceDays = w.practiceDays + Math.floorDiv(now, Scheduling.day),
          session = Some(question.credited(card, good))
        )
        val pause = w.feedbackMode == "always" || (w.feedbackMode == "miss" && !good) ||
          (w.feedbackMode == "notes" && question.hasNotes)
        val next = if pause then done.copy(screen = "feedback") else present(done)
        fuccess(TrainerResult(next, Some(MoveOutcome.accepted)))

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
  ): Fu[TrainerResult] =
    if action == "move" && w.screen == "review" then answer(w, value, now)
    else if action == "move" && w.screen == "lead" then
      val s = w.session.get
      val card = w.byId(s.queue.head)
      if card.path(s.lead.head).move != value then fuccess(TrainerResult(w, Some(MoveOutcome.retry)))
      else
        val next = w.copy(
          screen = if s.lead.tail.isEmpty then "review" else "lead",
          session = Some(s.copy(lead = s.lead.tail))
        )
        fuccess(TrainerResult(next, Some(MoveOutcome.accepted)))
    else
      transition(w, action, value, now, recent).map: next =>
        val retained = next.parkedFills.filter((id, _) => next.books.exists(_.id == id))
        val updated =
          if next.active == w.active then next.copy(parkedFills = retained)
          else
            val parked = w.fill
              .filter(_ => next.books.exists(_.id == w.active))
              .fold(retained): draft =>
                retained.updated(w.active, draft.copy(running = false))
            next.copy(fill = parked.get(next.active), parkedFills = parked - next.active)
        TrainerResult(updated)

  private def transition(
      w: Workbook,
      action: String,
      value: String,
      now: Long,
      recent: Option[() => Fu[Vector[FinishedOpening]]]
  ): Fu[Workbook] =
    def sync(next: => Workbook) = fuccess(next)
    def in(screens: String*) = screens.contains(w.screen)
    action match
      // Keep every choice in a resumed draft even when the lesson has since shortened.
      case "view" if in("build") && guidedComplete(w) => sync(w.copy(screen = "save"))
      case "view" => sync(w)
      case "advanceReview" if in("feedback") => sync(present(w))
      case "inspectReview" if in("review") =>
        val q = Review(w)
        val s = q.session
        val next = if q.demonstration then s
        else s.copy(assist = s.assist.max(1), missed = s.missed + s.queue.head, feedback = "")
        sync(w.copy(screen = "reviewDetails", session = Some(next)))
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
        val ids = ownMoves.map(_.id).toVector.distinct
        sync(startReview(w, ids, in("intro"), branch = w.path, focused = ids.toSet))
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
        val q = Review(w)
        val s = q.session
        if q.demonstration then sync(w)
        else
          sync(
            w.copy(session =
              Some(
                s.copy(
                  assist = if action == "hint" then s.assist.max(1) else 2,
                  missed = s.missed + s.queue.head,
                  feedback = ""
                )
              )
            )
          )
      case "repeat" if in("results") =>
        val s = w.session.get
        sync(present(w.copy(session = Some(s.repeat))))
      case "bonus" if in("results") =>
        val card = w.byId(w.session.get.lastAnswer)
        val line = card.path :+ card.answer
        val b = w.repertoireFor(card)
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
      case "note" =>
        require(value.length <= 1500)
        val key = Position.key(Position.at(w.path))
        sync(
          w.update(
            w.book.copy(notes =
              if value.trim.isEmpty then w.book.notes - key
              else w.book.notes.updated(key, value.trim)
            )
          )
        )
      case "exclude" if !own(w) =>
        require(Position.state(Position.at(w.path)).legalMoves.exists(_.value == value))
        val k = Position.key(Position.at(w.path)) + ":" + value
        sync(
          w.copy(guided = false)
            .update(
              w.book.copy(excluded =
                if w.book.excluded(k) then w.book.excluded - k
                else w.book.excluded + k
              )
            )
        )
      case "settings" if !w.guided => sync(w.copy(screen = "settings"))
      case "practicePath" if Set("individual", "whole", "once", "autoReplay")(value) =>
        sync(w.copy(practicePath = value))
      case "feedbackMode" if Set("auto", "always", "miss", "notes")(value) =>
        sync(w.copy(feedbackMode = value))
      case "toggleAnswer" if own(w) =>
        val k = Position.key(Position.at(w.path)) + ":" + value
        require(w.book.moves.exists(_.id == k))
        sync(
          w.copy(guided = false)
            .update(w.book.copy(paused = if w.book.paused(k) then w.book.paused - k else w.book.paused + k))
        )
      case "goal" =>
        val g = value.toIntOption.filter(n => Set(50, 100, 150, 300, 500)(n)).getOrElse(invalid())
        sync(w.update(w.book.copy(goal = g)))
      case "dailyGoal" =>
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
      case "fillStep" if w.fill.isDefined =>
        Autofill.batch(w.book, w.fill.get.copy(running = true), lookup).map(f => w.copy(fill = Some(f)))
      case "pause" if w.fill.isDefined => sync(w.copy(fill = w.fill.map(_.copy(running = false))))
      case "applyFill" if w.fill.isDefined =>
        val drafts = w.fill.get.drafts
        val nextScreen = if in("fill") then "book" else "build"
        sync(
          w.update(w.book.copy(generated = (w.book.generated ++ drafts).distinct))
            .copy(screen = nextScreen, fill = None)
        )
      case "discardFill" if w.fill.isDefined =>
        val nextScreen = if in("fill") then "book" else "build"
        sync(w.copy(screen = nextScreen, fill = None))
      case "removeFill" if in("settings") => sync(w.copy(screen = "removeFill"))
      case "removeFill" if in("removeFill") =>
        sync(w.update(w.book.copy(generated = Vector.empty)).copy(screen = "book"))

      // Unified Opening Studio actions
      case "selectBook" =>
        require(w.books.exists(_.id == value))
        sync(studioBase(w).copy(active = value, screen = "build", path = Vector.empty, more = false))
      case "selectSide" if Set("red", "black")(value) =>
        if w.book.side == value then sync(studioBase(w).copy(screen = "build", more = false))
        else
          w.books.find(_.side == value) match
            case Some(target) =>
              sync(
                studioBase(w).copy(active = target.id, screen = "build", path = Vector.empty, more = false)
              )
            case None =>
              val created = Repertoire(java.util.UUID.randomUUID().toString, value)
              sync(
                studioBase(w).copy(
                  books = w.books :+ created,
                  active = created.id,
                  screen = "build",
                  path = Vector.empty,
                  more = false
                )
              )
      case "studioPlay" =>
        val base = studioBase(w).copy(screen = "build")
        val wasOwn = own(base)
        append(base, value).map: after =>
          if wasOwn then after.update(after.book.save(after.path))
          else after
      case "studioAddMove" =>
        val base = studioBase(w).copy(screen = "build")
        require(own(base), "Can only add repertoire answers on your side's turn")
        append(base, value).map: after =>
          base.update(base.book.save(after.path))
      case "studioDeleteMove" =>
        val base = studioBase(w).copy(screen = "build")
        val posKey = Position.key(Position.at(base.path))
        require(base.book.moves.exists(d => d.position == posKey && d.answer.move == value))
        sync(base.update(base.book.deleteMove(posKey, value)))
      case "setPath" =>
        val moves = value.trim.split("\\s+").filter(_.nonEmpty).toVector
        require(moves.size <= 64, "Opening line is too long")
        val reset = studioBase(w).copy(screen = "build", path = Vector.empty, more = false)
        moves.foldLeft(fuccess(reset))((curr, m) => curr.flatMap(append(_, m)))
      case "studioMore" =>
        sync(studioBase(w).copy(screen = "build", more = !w.more))
      case "studioStats" =>
        sync(studioBase(w).copy(screen = "build", statistics = !w.statistics))
      case "studioGap" =>
        val base = studioBase(w).copy(screen = "build")
        Coverage
          .inspect(base.book, if value == "local" then base.path else Vector.empty, lookup)
          .map: coverage =>
            coverage.gaps.headOption.fold(base)(g => base.copy(path = g.path, more = false))
      case "studioCreateFolder" =>
        val parts = if value.contains("\n") then value.split("\n", 2) else value.split(":", 2)
        require(parts.length == 2 && Set("red", "black")(parts(0)))
        val (side, rawName) = (parts(0), parts(1).trim)
        require(rawName.nonEmpty && rawName.length <= 80)
        val existing = w.folders.getOrElse(side, Vector.empty)
        sync(
          w.copy(
            guided = false,
            folders = w.folders.updated(side, (existing :+ rawName).distinct),
            collapsedFolders = w.collapsedFolders - (side + ":" + rawName)
          )
        )
      case "studioRenameFolder" =>
        val parts = value.split("\n", 3)
        require(parts.length == 3 && Set("red", "black")(parts(0)))
        val (side, oldName, newName) = (parts(0), parts(1), parts(2).trim)
        val existing = w.folders.getOrElse(side, Vector.empty)
        require(oldName.nonEmpty && existing.contains(oldName) && newName.nonEmpty && newName.length <= 80)
        if oldName == newName then sync(w)
        else
          val nextFolders = existing.map(f => if f == oldName then newName else f).distinct
          val nextBooks =
            w.books.map(b => if b.side == side && b.folder == oldName then b.copy(folder = newName) else b)
          val oldKey = side + ":" + oldName
          val newKey = side + ":" + newName
          val nextCollapsed =
            if w.collapsedFolders(oldKey) then (w.collapsedFolders - oldKey) + newKey else w.collapsedFolders
          sync(
            w.copy(
              folders = w.folders.updated(side, nextFolders),
              books = nextBooks,
              collapsedFolders = nextCollapsed
            )
          )
      case "studioDeleteFolder" =>
        val parts = value.split("\n", 3)
        require(parts.length == 3 && Set("red", "black")(parts(0)))
        val (side, folderName, mode) = (parts(0), parts(1), parts(2))
        val existing = w.folders.getOrElse(side, Vector.empty)
        require(folderName.nonEmpty && existing.contains(folderName) && Set("keep", "deleteBooks")(mode))
        val nextFolders = existing.filterNot(_ == folderName)
        val nextCollapsed = w.collapsedFolders - (side + ":" + folderName)
        if mode == "keep" then
          val nextBooks =
            w.books.map(b => if b.side == side && b.folder == folderName then b.copy(folder = "") else b)
          sync(
            w.copy(
              folders = w.folders.updated(side, nextFolders),
              books = nextBooks,
              collapsedFolders = nextCollapsed
            )
          )
        else
          val remaining = w.books.filterNot(b => b.side == side && b.folder == folderName)
          val ensured =
            if remaining.exists(_.side == side) then remaining
            else remaining :+ Repertoire(java.util.UUID.randomUUID().toString, side)
          val activeStillExists = ensured.exists(_.id == w.active)
          val nextActive =
            if activeStillExists then w.active else ensured.find(_.side == side).getOrElse(ensured.head).id
          sync(
            studioBase(w).copy(
              folders = w.folders.updated(side, nextFolders),
              books = ensured,
              active = nextActive,
              screen = "build",
              path = if activeStillExists then w.path else Vector.empty,
              collapsedFolders = nextCollapsed
            )
          )
      case "studioToggleFolder" =>
        val parts = value.split(":", 2)
        require(parts.length == 2 && Set("red", "black")(parts(0)))
        val collapsed = w.collapsedFolders
        sync(w.copy(collapsedFolders = if collapsed(value) then collapsed - value else collapsed + value))
      case "studioCreateBook" =>
        val parts = value.split("\n", 3)
        require(parts.length == 3 && Set("red", "black")(parts(0)))
        val (side, folder, rawName) = (parts(0), parts(1), parts(2).trim)
        require(rawName.length <= 80)
        require(folder.isEmpty || w.folders.getOrElse(side, Vector.empty).contains(folder))
        val b = Repertoire(java.util.UUID.randomUUID().toString, side, rawName, folder = folder)
        val nextCollapsed =
          if folder.nonEmpty then w.collapsedFolders - (side + ":" + folder) else w.collapsedFolders
        sync(
          studioBase(w).copy(
            books = w.books :+ b,
            active = b.id,
            screen = "build",
            path = Vector.empty,
            more = false,
            collapsedFolders = nextCollapsed
          )
        )
      case "studioRenameBook" =>
        val parts = value.split("\n", 2)
        require(parts.length == 2)
        val (bookId, newName) = (parts(0), parts(1).trim)
        require(newName.nonEmpty && newName.length <= 80)
        val target = w.books.find(_.id == bookId).getOrElse(invalid())
        sync(w.update(target.copy(name = newName)))
      case "studioMoveBook" =>
        val parts = value.split("\n", 2)
        require(parts.length == 2)
        val (bookId, folder) = (parts(0), parts(1))
        val target = w.books.find(_.id == bookId).getOrElse(invalid())
        require(folder.isEmpty || w.folders.getOrElse(target.side, Vector.empty).contains(folder))
        val nextCollapsed =
          if folder.nonEmpty then w.collapsedFolders - (target.side + ":" + folder) else w.collapsedFolders
        sync(w.update(target.copy(folder = folder)).copy(collapsedFolders = nextCollapsed))
      case "studioDeleteBook" =>
        val target = w.books.find(_.id == value).getOrElse(invalid())
        val remaining = w.books.filterNot(_.id == value)
        val ensured =
          if remaining.exists(_.side == target.side) then remaining
          else remaining :+ Repertoire(java.util.UUID.randomUUID().toString, target.side)
        val nextActive =
          if w.active == value then ensured.find(_.side == target.side).getOrElse(ensured.head).id
          else w.active
        sync(
          studioBase(w).copy(
            books = ensured,
            active = nextActive,
            screen = "build",
            path = if w.active == value then Vector.empty else w.path,
            more = false
          )
        )
      case "studioApplyStarter" =>
        val base = studioBase(w).copy(screen = "build", path = Vector.empty, more = false)
        val (_, seedMoves, _) =
          OpeningIdeas.startersFor(base.book.side).find(_._1 == value).getOrElse(invalid())
        val seeded = seedMoves.foldLeft(fuccess(base))((curr, m) => curr.flatMap(append(_, m)))
        val targetPlies = if base.book.side == "red" then 9 else 10
        seeded
          .flatMap(curr => extend(curr, (targetPlies - curr.path.size).max(0)))
          .map: extended =>
            val trimmed =
              if extended.path.nonEmpty && Position.side(Position.at(extended.path.init)) != base.book.side
              then extended.path.init
              else extended.path
            val finalTrail = if trimmed.nonEmpty then trimmed else extended.path
            extended.update(extended.book.save(finalTrail)).copy(path = finalTrail)
      case "studioAutofill" =>
        val startPath = if value == "branch" then w.path else Vector.empty
        val initial = Fill(Vector(startPath), Vector.empty, Set.empty, 0, running = true)
        val base = studioBase(w).copy(screen = "build", fill = Some(initial))
        Autofill.batch(base.book, initial, lookup).map(f => base.copy(fill = Some(f)))
      case "studioRemoveFill" =>
        sync(w.update(w.book.copy(generated = Vector.empty)))
      case "studioPractice" =>
        val parts = value.split("\n", 2)
        val (scope, mode) = if parts.length == 2 then (parts(0), parts(1)) else ("global", value)
        require(Set("daily", "due", "early", "all", "line", "weak")(mode))
        val books =
          if scope == "global" then w.books
          else if scope.startsWith("folder:") then
            val fParts = scope.stripPrefix("folder:").split(":", 2)
            require(fParts.length == 2)
            w.books.filter(b => b.side == fParts(0) && b.folder == fParts(1))
          else if scope == "branch" || scope == "book" || scope.startsWith("move:") then Vector(w.book)
          else Vector(w.books.find(_.id == scope).getOrElse(invalid()))
        val candidates =
          if scope == "branch" then
            val posKey = Position.key(Position.at(w.path))
            w.book.cardsFrom(posKey)
          else if scope.startsWith("move:") then
            val id = Position.key(Position.at(w.path)) + ":" + scope.stripPrefix("move:")
            val card = w.book.moves.find(_.id == id).getOrElse(invalid())
            (w.book.cards.filter(_.id == id) ++ w.book.cardsFrom(Position.key(card.answer.fen)))
              .distinctBy(_.id)
          else books.flatMap(_.cards).distinctBy(_.id)
        val picked = Scheduling.pick(w, candidates, mode, now)
        val branch = if scope == "branch" then w.path
        else if scope.startsWith("move:") then
          w.path :+ Position.play(Position.at(w.path), scope.stripPrefix("move:"))
        else Vector.empty
        val focused = Option.when(scope.startsWith("move:"))(Decision(w.path, branch.last).id).toSet
        sync(if picked.isEmpty then studioBase(w).copy(screen = "build")
        else
          startReview(
            w.copy(guided = false),
            picked,
            branch = branch,
            books = books,
            focused = focused,
            onePerPosition = Scheduling.onePerPosition(mode)
          ))
      case "exitPractice" =>
        val lastPath = w.session
          .flatMap(s => Option(s.lastAnswer).filter(_.nonEmpty).orElse(s.queue.headOption))
          .flatMap(w.byId.get)
          .map(_.path)
          .getOrElse(w.path)
        sync(studioBase(w).copy(screen = "build", path = lastPath, more = false))
      case "studioEditCard" =>
        val cardOpt = w.session
          .flatMap(_.queue.headOption)
          .orElse(w.session.map(_.lastAnswer).filter(_.nonEmpty))
          .flatMap(w.byId.get)
        val cardBookId = cardOpt.fold(w.active)(c => w.repertoireFor(c).id)
        sync(
          studioBase(w).copy(
            active = cardBookId,
            screen = "build",
            path = cardOpt.fold(w.path)(_.path),
            more = false
          )
        )
      case "studioGameGap" if recent.isDefined =>
        recent.get
          .apply()
          .flatMap: games =>
            val d = games.find(_.id == value).flatMap(_.departure(w.book)).getOrElse(invalid())
            d.path.foldLeft(sync(studioBase(w).copy(screen = "build", path = Vector.empty, more = false)))(
              (draft, ply) => draft.flatMap(append(_, ply.move))
            )
      case "studioOpenModel" =>
        sync(w.copy(guided = false, screen = "model", model = None, menuOrigin = "build"))
      case "studioCloseModel" =>
        sync(studioBase(w).copy(screen = "build"))
      case _ => invalid()
