package lila.openingTrainer

import scala.concurrent.Future
import play.api.libs.json.*
import lila.core.i18n.{ I18nKey, Translate }
import lila.xiangqi.Xiangqi

private[openingTrainer] final class TrainerView(
    w: Workbook,
    lookup: Lookup,
    coverageFor: Repertoire => Fu[Coverage],
    examples: String => Fu[Vector[(String, String)]],
    modelGame: String => Fu[ModelGame],
    recent: Option[() => Fu[Vector[FinishedOpening]]],
    chinese: Boolean,
    now: Long
)(using
    Executor,
    Translate
):
  private def t(key: String, args: Any*): String = I18nKey("openingTrainer:" + key).txt(args*)
  private val book = w.book
  private val path = w.path
  private val fen = Position.at(path)
  private val key = Position.key(fen)
  private val own = Position.side(fen) == book.side
  private def label(p: Ply) = p.label(chinese)
  private def bookName(b: Repertoire) = if b.name.nonEmpty then b.name else t(b.side)
  private def a(
      id: String,
      text: String,
      value: String,
      detail: String = "",
      kind: String = "secondary"
  ) =
    Json.obj("id" -> id, "value" -> value, "label" -> text, "detail" -> detail, "kind" -> kind)
  private def button(id: String, key: String, value: String = "", kind: String = "secondary") =
    a(id, t(key), value, kind = kind)
  private def primary(id: String, key: String, value: String = "") = button(id, key, value, "primary")
  private def heading(key: String) = a("", t(key), "", kind = "heading")
  private def meta(icon: String, text: String) = Json.obj("badge" -> Json.obj("icon" -> icon, "text" -> text))
  private def meter(key: String, value: Int, tone: String) =
    heading(key) ++ Json.obj("percent" -> value, "tone" -> tone)
  private def nav(action: JsObject) = action ++ Json.obj("kind" -> "back")
  private def accessory(action: JsObject) = Json.obj("accessory" -> action)
  private def page(title: String, body: String, actions: Seq[JsObject], info: Seq[String] = Nil) =
    Json.obj(
      "screen" -> w.screen,
      "title" -> title,
      "body" -> body,
      "context" -> (if w.guided || Set("home", "welcome", "createRed", "createBlack")(w.screen) then ""
                    else bookName(book)),
      "actions" -> actions,
      "info" -> info.filter(_.nonEmpty)
    )
  private def board(
      trail: Trail,
      side: String,
      interactive: Boolean = false,
      arrow: Option[String] = None,
      origin: String = Position.root
  ) =
    val current = trail.lastOption.fold(origin)(_.fen)
    Json.obj(
      "board" -> Json.obj(
        "fen" -> current,
        "side" -> side,
        "lastMove" -> trail.lastOption.map(_.move),
        "arrow" -> arrow,
        "legal" -> (if interactive then Position.state(current).legalMoves.map(_.value)
                    else Vector.empty[String]),
        "opening" -> trailName(trail),
        "trail" -> trail
          .grouped(2)
          .zipWithIndex
          .map((pair, i) => s"${i + 1}. ${pair.map(label).mkString(" ")}")
          .mkString(" "),
        "frames" -> trail.indices
          .takeRight(2)
          .map(i =>
            Json.obj(
              "from" -> trail.lift(i - 1).fold(origin)(_.fen),
              "fen" -> trail(i).fen,
              "move" -> trail(i).move
            )
          )
      )
    )
  private def due(cards: Vector[Decision]) = cards.count(c => w.memory.get(c.id).forall(_.due <= now))
  private def mastery(cards: Vector[Decision]) = if cards.isEmpty then 0
  else (100 * cards.map(c => w.memory.get(c.id).fold(0d)(_.mastery)).sum / cards.size).round.toInt
  private def next(cards: Vector[Decision]): String =
    val scheduled = cards.flatMap(c => w.memory.get(c.id).map(_.due))
    if cards.isEmpty then ""
    else if due(cards) > 0 then t("dueCount", due(cards))
    else
      val days = math.ceil((scheduled.min - now).toDouble / Scheduling.day).toInt.max(1)
      if days == 1 then t("tomorrow") else t("nextDays", days)
  private def note = book.notes.getOrElse(key, "")
  private def noteAction = a("note", t("note"), note, kind = "text")
  private def source = t("source")
  private def frequency(p: Double) = if p <= 0 then t("noGames") else t("oneIn", (1 / p).round.max(1))
  private val home = nav(button("home", "home"))
  private val backToBook = nav(button("book", "backToBook", book.id))
  private def backToMenu = nav(
    button(
      "returnMenu",
      w.menuOrigin match
        case "home" => "home"
        case "build" => "editHere"
        case "saved" => "saved"
        case _ => "backToBook"
    )
  )
  private def reviewAction(mode: String) = button("review", mode, mode)
  private def nameFor(fen: String, ply: Ply) = OpeningIdeas(fen, ply.move).map(k => t(k + "Name"))
  private def trailName(p: Trail) =
    p.indices.reverseIterator.flatMap(i => nameFor(Position.at(p.take(i)), p(i))).nextOption()

  def render(): Fu[JsObject] = content().map: result =>
    if result.keys.contains("board") then result else result ++ board(path, book.side)

  private def folderChoices(side: String, selected: String) =
    val names = w.folders.getOrElse(side, Vector.empty)
    if names.isEmpty then Vector.empty
    else
      Vector(heading("folder")) ++ ("" +: names).map: name =>
        a("pickFolder", if name.isEmpty then t("defaultFolder") else name, name) ++ Json.obj(
          "selected" -> (selected == name)
        )

  private def homePage(): Fu[JsObject] =
    val reviewed = w.memory.values.count(m => m.last / Scheduling.day == now / Scheduling.day)
    val recommended = Scheduling.pick(w, w.cards, "daily", now).size
    val practice = if recommended > 0 then
      button("review", "practice", "daily") ++ meta("due", t("dueCount", recommended))
    else button("practice", "practice") ++ meta("correct", t("reviewedToday", reviewed))
    Future
      .traverse(w.books.sortBy(_.side != "red")): b =>
        val coverage = if b.allLines.isEmpty then fuccess(Coverage(0, Vector.empty, 0)) else coverageFor(b)
        coverage.map: c =>
          val prepared = c.answered > 0 && c.gaps.isEmpty && c.unknown == 0
          val n = if prepared then mastery(b.cards) else c.percent
          val detail = t(if prepared then "masteredPercent" else "preparedPercent", n)
          a("book", bookName(b), b.id, detail, kind = "repertoire") ++
            Json.obj(
              "side" -> b.side,
              "folder" -> b.folder,
              "percent" -> n,
              "tone" -> (if prepared then "mastery" else "coverage")
            )
      .map: books =>
        page(
          t("homeTitle"),
          "",
          Vector("red", "black").flatMap { side =>
            val sideHeading = heading(side + "Openings") ++ Json.obj("side" -> side) ++ accessory(
              button("addFolder", "addFolder", side)
            )
            sideHeading +: ("" +: w.folders.getOrElse(side, Vector.empty)).flatMap { name =>
              val id = side + ":" + name
              val expanded = !w.collapsedFolders(id)
              val folder = a(
                "toggleFolder",
                if name.isEmpty then t("defaultFolder") else name,
                id,
                kind = "folder"
              ) ++ Json.obj("side" -> side, "selected" -> expanded) ++ accessory(
                button("addBook", "addBook", id)
              )
              folder +: books.filter(row =>
                expanded && (row \ "side").as[String] == side && (row \ "folder").as[String] == name
              )
            }
          } ++ Vector(
            heading("dailyTasks") ++ meta("streak", t("streakDays", Scheduling.streak(w, now))),
            practice,
            button("model", "model"),
            heading("myGames")
          ) ++ recent.map(_ => button("games", "reviewGames")) ++
            Option.when(recent.isEmpty)(button("signIn", "sync"))
        )

  private def content(): Fu[JsObject] = w.screen match
    case "home" => homePage()
    case "saved" =>
      coverageFor(book).map: coverage =>
        page(
          t("saved"),
          "",
          Vector(
            meter("coverageCaption", coverage.percent, "coverage") ++ accessory(
              button("autofill", "autofill")
            ),
            a("", t("savedCount", book.cards.size), "", kind = "fact"),
            button("gap", "localGap", "local"),
            button("gap", "gap"),
            primary("recall", "recall"),
            button("continue", "continue"),
            noteAction,
            a("spar", t("spar"), fen),
            backToBook
          )
        )

    case "games" =>
      recent
        .fold(fuccess(Vector.empty[FinishedOpening]))(_.apply())
        .map: games =>
          val rows = games
            .filter(_.side == book.side)
            .map: game =>
              val opponent = if game.opponent.isEmpty then t("anonymousOpponent") else game.opponent
              game.departure(book) match
                case Some(d) =>
                  a(
                    "gameGap",
                    opponent,
                    game.id,
                    t("gameDeparture", d.path.size / 2 + 1, label(d.answer)),
                    "row"
                  )
                case None => a("playedGame", opponent, game.id, t("gameMatched"), "row")
          page(
            t("myGames"),
            if rows.isEmpty then t("noFinishedGames") else t("compareGames"),
            rows :+ backToMenu
          )
    case "bonusPlayed" =>
      lookup(Position.at(path.init)).map: counts =>
        val n = counts.moves.find(_._1 == path.last.move).fold(0)(_._2)
        page(
          t("bonus"),
          if n > 0 then t("bonusRecorded", n) else t("bonusLegal"),
          Vector(primary("results", "bonusDone"))
        ) ++ board(path, book.side)
    case "model" =>
      examples(fen).map: games =>
        page(
          t("model"),
          if games.isEmpty then t("noModel") else source,
          games.map((id, players) => a("modelOpen", players, id, kind = "row")) :+ backToMenu
        ) ++ board(path, book.side)
    case "modelPlay" =>
      val cursor = w.model.get
      modelGame(cursor.id).map: g =>
        val path = g.line.take(cursor.ply)
        val recorded = g.line.lift(cursor.ply)
        val idea = path.lastOption
          .flatMap(p => OpeningIdeas(path.dropRight(1).lastOption.fold(g.initial)(_.fen), p.move))
          .map(k => t(k + "Idea"))
        val prompt = if recorded.isEmpty then t("modelEnd")
        else if cursor.hint then t("playShown", label(recorded.get))
        else if cursor.missed then t("modelMiss")
        else t("modelGuess")
        val actions = Option.when(recorded.nonEmpty)(primary("modelNext", "modelNext")).toVector ++
          Option.when(recorded.nonEmpty && !cursor.hint)(primary("modelHint", "hint")) ++
          Option.when(cursor.ply > 0)(button("modelPrev", "modelPrev")) ++
          Vector(a("game", t("modelAnalysis"), cursor.id), nav(button("model", "model")))
        page(
          g.players,
          prompt,
          actions,
          Vector(g.result, t("modelProgress", cursor.ply, g.line.size)) ++ idea
        ) ++
          board(path, book.side, recorded.nonEmpty, recorded.filter(_ => cursor.hint).map(_.move), g.initial)
    case "build" =>
      val coverage =
        if !w.guided && path.isEmpty then coverageFor(book).map(c => Some(c.percent)) else fuccess(None)
      lookup(fen).zip(coverage).map(build)

    case "book" =>
      coverageFor(book).map: coverage =>
        val cards = book.cards
        val preparation =
          meter("coverageCaption", coverage.percent, "coverage") ++ accessory(button("autofill", "autofill"))
        val learning = Option
          .when(cards.nonEmpty)(
            Vector(
              meter("masteryCaption", mastery(cards), "mastery"),
              primary("practice", "practice") ++ meta(
                if due(cards) > 0 then "due" else "scheduled",
                next(cards)
              )
            )
          )
          .toVector
          .flatten
        page(
          bookName(book),
          "",
          Vector(preparation, primary("build", "build") ++ meta("saved", t("savedCount", cards.size))) ++
            learning ++ Vector(
              heading("tools"),
              button("gap", "gap"),
              button("branches", "branches"),
              button("library", "library")
            ) ++
            recent.map(_ => button("games", "myGames")) ++ Vector(button("settings", "settings"), home),
          Option.when(coverage.unknown > 0)(t("noBookEvidence", coverage.unknown)).toVector
        )
    case _ => fuccess(simple())

  private def build(counts: Counts, completion: Option[Int]): JsObject =
    val saved = book.from.getOrElse(key, Vector.empty)
    val legal = Position.state(fen).legalMoves.map(_.value)
    val candidates = (saved.map(_.answer.move) ++ counts.moves.map(_._1)).distinct.filter(legal.contains)
    val showSaved = !w.guided && own && saved.nonEmpty && !w.more
    val rows = if showSaved then saved.map(_.answer.move).distinct
    else if w.more then candidates
    else candidates.take(if w.guided && path.isEmpty then 4 else if w.guided then 5 else 6)
    val options = rows.flatMap: move =>
      val ply = Position.play(fen, move)
      val idea = OpeningIdeas(fen, move)
      val excluded = book.excluded(key + ":" + move)
      val details = Vector(
        idea.fold("")(k => t(k + "Idea")),
        if saved.exists(_.answer.move == move) then t("savedMove") else "",
        if book.paused(key + ":" + move) then t("pausedMove") else "",
        if excluded then t("excluded") else ""
      ).filter(_.nonEmpty).mkString(" · ")
      val results = Option
        .when(w.statistics)(counts.outcomes.getOrElse(move, (0, 0, 0)))
        .map: (red, draws, black) =>
          Json.obj(
            "red" -> red,
            "draws" -> draws,
            "black" -> black,
            "total" -> counts.total,
            "sample" -> t("counts", red + draws + black, counts.total),
            "description" -> t("outcomes", red, draws, black)
          )
      val row = a(
        "move",
        Vector(Some(label(ply)), idea.map(k => t(k + "Name"))).flatten.mkString("  "),
        move,
        details,
        "move"
      ) ++ Json.obj(
        "previewFen" -> ply.fen,
        "notation" -> label(ply),
        "name" -> idea.map(k => t(k + "Name")),
        "results" -> results
      ) ++ (if own then Json.obj() else meta("", frequency(book.chance(path) * counts.fraction(move))))
      Vector(row) ++ Option.when(w.more && own && !w.guided && saved.exists(_.answer.move == move))(
        button("toggleAnswer", if book.paused(key + ":" + move) then "enable" else "disable", move)
      ) ++ Option.when(w.more && !own && !w.guided)(
        button("exclude", if excluded then "restore" else "exclude", move)
      )
    val haveOwn = path.indices.exists(i => Position.side(Position.at(path.take(i))) == book.side)
    val auxiliary = Vector.newBuilder[JsObject]
    if candidates.size > rows.size || w.more || !w.guided then
      auxiliary += button("more", if w.more then "fewer" else "more")
    if path.nonEmpty then auxiliary += nav(button("back", "back"))
    else if w.guided then auxiliary += home
    if haveOwn then auxiliary += primary("finish", "finish")
    if !w.guided && path.isEmpty then auxiliary += primary("gap", "gap")
    if !w.guided then
      auxiliary ++= Vector(
        heading("tools"),
        noteAction,
        a("analysis", t("analysis"), fen, kind = "utility"),
        a("spar", t("spar"), fen),
        button("model", "model"),
        button("gap", "localGap", "local"),
        if path.nonEmpty then button("book", "backToBook", book.id) else backToBook
      )
    val intro = if w.guided && path.isEmpty then t("firstMove")
    else if w.guided then t("opponentPlayed", label(path.last), path.size / 2 + 1)
    else if own then t("chooseOwn")
    else t("chooseOpponent")
    val chance = book.chance(path)
    val facts = Vector(
      note,
      if counts.total == 0 then t("noData") else "",
      if !w.guided && path.nonEmpty && chance > 0 && chance < 1d / book.goal then t("threshold", book.goal)
      else "",
      if !w.guided && saved.nonEmpty && !book.allLines.exists(_.map(_.move).startsWith(path.map(_.move))) then
        t("transposed")
      else ""
    )
    page(
      if w.guided then t("buildFirst") else if path.isEmpty && own then t("build") else intro,
      if w.guided then intro else "",
      completion
        .map(n => meter("coverageCaption", n, "coverage") ++ accessory(button("autofill", "autofill")))
        .toVector ++ Vector(
        heading(if showSaved then "savedMove" else "candidates") ++ accessory(
          button("stats", if w.statistics then "hideStats" else "stats", w.statistics.toString)
        )
      ) ++
        options ++ auxiliary.result() ++ Option
          .when(!w.guided && completion.isEmpty)(button("autofill", "autofill")),
      facts
    ) ++ board(path, book.side, true)

  private def simple(): JsObject = w.screen match
    case "welcome" =>
      page(t("title"), t("welcome"), Vector(primary("start", "start")), Vector(source)) ++ board(
        Vector.empty,
        "red"
      )
    case "rejoin" | "coverageReached" =>
      page(
        t("saveTitle"),
        if w.screen == "rejoin" then t("transposed") else t("threshold", book.goal),
        Vector(primary("save", "save"), button("continue", "editHere"), nav(button("back", "back")))
      ) ++ board(path, book.side)
    case "save" =>
      page(
        t("saveTitle"),
        t("saveText"),
        Vector(primary("save", "save"), nav(button("back", "back"))) ++ Option.when(w.guided)(
          button("restart", "restart")
        )
      ) ++ board(path, book.side)
    case "intro" =>
      page(t("ready"), t("spaced"), Vector(primary("recall", "recall"))) ++ board(path, book.side)
    case "folderRed" | "folderBlack" =>
      page(
        t("addFolder"),
        "",
        Vector(
          a("createFolder", I18nKey("inbox:folderName").txt(), "", kind = "text") ++ Json.obj(
            "submit" -> t("addFolder")
          ),
          home
        )
      )
    case "createRed" | "createBlack" =>
      val side = if w.screen == "createRed" then "red" else "black"
      page(
        t("addBook"),
        "",
        Vector(heading("chosenSide")) ++ Vector("red", "black").map(c =>
          button("chooseSide", c, c) ++ Json.obj("selected" -> (c == side))
        ) ++ folderChoices(side, w.draftFolder) ++ Vector(
          a("createBook", t("name"), "", kind = "text") ++ Json.obj("submit" -> t("addBook")),
          home
        )
      )
    case "gapsIntro" => page(t("gapsTitle"), t("gapsIntro"), Vector(primary("home", "continue")))
    case "rename" =>
      page(t("newName"), "", Vector(a("rename", t("name"), book.name, kind = "text"), backToBook))
    case "practice" =>
      val count = due(book.cards)
      val actions = Vector.newBuilder[JsObject]
      actions += meter("masteryCaption", mastery(book.cards), "mastery")
      def option(mode: String, n: Int, icon: String = "") =
        reviewAction(mode) ++ meta(icon, t(if icon == "due" then "dueCount" else "moveCount", n))
      val daily = Scheduling.pick(w, book.cards, "daily", now).size
      if daily > 0 then actions += option("daily", daily, "due")
      if count > 0 then actions += option("due", count, "due")
      else if book.cards.nonEmpty then
        actions += option("early", Scheduling.pick(w, book.cards, "early", now).size)
      val weak = book.cards.count(c => w.memory.get(c.id).exists(_.lapses > 0))
      if weak > 0 then actions += option("weak", weak)
      if book.cards.nonEmpty then
        actions ++= Vector(option("all", book.cards.size), button("branches", "specific"))
      else actions += primary("build", "build")
      actions += backToMenu
      page(t("practice"), "", actions.result())
    case "review" => review()
    case "lead" =>
      val s = w.session.get
      val item = w.byId(s.queue.head)
      val i = s.lead.head
      val ply = item.path(i)
      page(t("practice"), t("lead", label(ply)), Vector(home)) ++ board(
        item.path.take(i),
        Position.side(item.fen),
        true,
        Some(ply.move)
      )
    case "feedback" =>
      val s = w.session.get
      val card = w.byId(s.lastAnswer)
      page(
        t("practice"),
        t(if s.lastAssisted then "assisted" else "correct"),
        Vector(primary("advanceReview", "continue"), home),
        w.books.flatMap(_.notes.get(card.position)).distinct
      ) ++ board(card.path :+ card.answer, Position.side(card.fen))
    case "reviewDetails" =>
      val item = w.byId(w.session.get.queue.head)
      page(
        t("details"),
        trailName(item.path).getOrElse(""),
        Vector(primary("resumeReview", "resumeReview"), a("analysis", t("analysis"), item.fen)),
        w.books.flatMap(_.notes.get(item.position)).distinct
      ) ++ board(item.path, Position.side(item.fen))
    case "branches" =>
      val options = book.from
        .getOrElse(key, Vector.empty)
        .map: d =>
          val cards = book
            .cardsFrom(Position.key(d.answer.fen)) ++ Option.when(own && book.cards.exists(_.id == d.id))(d)
          val active = cards.distinctBy(_.id)
          a("branch", label(d.answer), d.answer.move, nameFor(fen, d.answer).getOrElse(""), "move") ++
            Json.obj("previewFen" -> d.answer.fen, "branchMastery" -> mastery(active)) ++
            meta(if due(active) > 0 then "due" else "scheduled", next(active))
      page(
        t("specific"),
        t("branchHelp"),
        options ++ Vector(primary("review", "practiceHere", "line"), button("continue", "editHere")) ++ Option
          .when(path.nonEmpty)(nav(button("back", "back"))) :+ (if path.nonEmpty then
                                                                  button("book", "backToBook", book.id)
                                                                else backToBook)
      ) ++ board(path, book.side)
    case "results" =>
      val s = w.session.get
      val total = s.graded.size
      val correct = (s.graded -- s.missed).size
      val cards = s.graded.toVector.flatMap(w.byId.get)
      val card = w.byId.get(s.lastAnswer)
      page(
        t("results"),
        "",
        Vector(
          meter("masteryCaption", mastery(cards), "mastery"),
          heading("sessionResults"),
          a("", t("progress", total, s.selected.size), "", kind = "fact"),
          a(
            "",
            t("accuracy", correct, total, if total == 0 then 0 else (100d * correct / total).round.toInt),
            "",
            kind = "fact"
          ),
          a("", next(cards), "", kind = "fact")
        ) ++
          (if s.tutorial then Vector(primary("gapsIntro", "continue"))
           else
             Vector(
               button("bonus", "bonus"),
               primary("home", "continue"),
               button("repeat", "repeat"),
               backToBook
             ))
      ) ++
        board(card.fold(path)(c => c.path :+ c.answer), card.fold(book.side)(c => Position.side(c.fen)))
    case "bonus" =>
      page(t("bonus"), t("bonusText", label(path.last)), Vector(button("results", "skip"))) ++ board(
        path,
        book.side,
        true
      )
    case "bonusEmpty" => page(t("bonus"), t("noModel"), Vector(primary("results", "bonusDone")))
    case "settings" =>
      page(
        t("settings"),
        bookName(book),
        Vector(a("rename", t("name"), book.name, kind = "text")) ++ folderChoices(
          book.side,
          book.folder
        ) ++ Vector(heading("targetCoverage")) ++ Vector(50, 100, 150, 300, 500).map(n =>
          a("goal", t("coverageGoal", n), n.toString, "") ++ Json.obj("selected" -> (n == book.goal))
        ) ++ Vector(heading("dailyTarget")) ++ Vector(10, 20, 50).map(n =>
          a("dailyGoal", t("dailyCount", n), n.toString, "") ++ Json.obj("selected" -> (n == w.dailyGoal))
        ) ++ Vector(a("", t("practicePath"), "", kind = "heading")) ++ Vector("individual", "whole", "once")
          .map(k => a("practicePath", t(k), k, "", "row") ++ Json.obj("selected" -> (k == w.practicePath)))
          ++ Vector(a("", t("feedbackMode"), "", kind = "heading")) ++ Vector(
            "auto",
            "always",
            "miss",
            "notes"
          ).map(k => a("feedbackMode", t(k), k, "", "row") ++ Json.obj("selected" -> (k == w.feedbackMode)))
          ++ Option.when(book.generated.nonEmpty)(button("removeFill", "removeFill")) :+ backToBook
      )
    case "fill" =>
      val f = w.fill.get
      val next = if f.pending.isEmpty then Vector.empty
      else if f.running then Vector(button("pause", "pause"))
      else Vector(primary("fillStep", if f.processed == 0 then "fillStep" else "resume"))
      page(
        t("autofill"),
        t("fillProgress", f.processed, f.drafts.size, f.pending.size),
        Vector(
          meter(
            "progressCaption",
            (100d * f.processed / (f.processed + f.pending.size).max(1)).round.toInt,
            "coverage"
          )
        ) ++ next ++ Option.when(f.drafts.nonEmpty)(primary("applyFill", "copy")) :+ button(
          "discardFill",
          "discard"
        ),
        Vector(t("fillHelp"), source)
      ) ++ Json.obj("advance" -> Option.when(f.running && f.pending.nonEmpty)("fillStep"))
    case "removeFill" =>
      page(t("removeFill"), t("removeFillHelp"), Vector(primary("removeFill", "removeFill"), backToBook))
    case "library" =>
      page(
        t("library"),
        t("libraryText"),
        OpeningIdeas.starters.map((m, k) =>
          a("preview", t(k + "Name"), m, t(k + "Idea"), "row")
        ) :+ backToBook
      )
    case "preview" =>
      val before = book.cards.size
      val added = book.save(path).cards.size - before
      page(
        trailName(path).getOrElse(t("preview")),
        t(
          "previewText",
          t(book.side),
          added,
          (path.indices.count(i => Position.side(Position.at(path.take(i))) == book.side) - added).max(0)
        ),
        Vector(primary("copy", "copy"), nav(button("library", "library"))),
        Vector(source)
      ) ++ board(path, book.side)
    case _ => page(t("title"), "", Vector(home))

  private def review(): JsObject =
    val s = w.session.get
    val id = s.queue.head
    val item = w.byId(id)
    val show = !s.tutorial && !w.memory.contains(id) && !s.shown(id)
    val reveal = show || s.assist >= 2
    val idea = OpeningIdeas(item.fen, item.answer.move)
    val hint = idea.map(k => t(k + "Idea")).orElse(w.books.flatMap(_.notes.get(item.position)).headOption)
    val body = if show then t("showFirst", label(item.answer))
    else if reveal then t("playShown", label(item.answer))
    else if s.assist > 0 then hint.getOrElse(t("originHint", Xiangqi.Uci.unsafe(item.answer.move).orig))
    else t("yourMove")
    val actions = if reveal then Vector.empty
    else if s.assist == 1 then Vector(button("reveal", "reveal"))
    else Vector(primary("hint", "hint"))
    page(
      t("practice"),
      body,
      actions ++ Vector(button("inspectReview", "details"), home),
      Vector(if s.feedback.nonEmpty then t(s.feedback) else "")
    ) ++ Json.obj(
      "counters" -> Vector(
        ("due", s.queue.size, "dueCount"),
        ("correct", s.successes.max(s.graded.size), "correctCount"),
        ("missed", s.mistakes, "missedCount")
      ).map((icon, value, key) => Json.obj("icon" -> icon, "value" -> value, "text" -> t(key, value))),
      "recall" -> Json.obj(
        "notation" -> (s"${item.path.size / 2 + 1}. " + (if reveal then label(item.answer) else "___")),
        "name" -> Option.when(reveal || s.assist > 0)(idea.map(k => t(k + "Name"))).flatten,
        "detail" -> Option.when(reveal)(hint).flatten
      )
    ) ++ board(item.path, Position.side(item.fen), true, Option.when(reveal)(item.answer.move))
