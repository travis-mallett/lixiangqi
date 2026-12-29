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
  private def context =
    if w.guided || Set("home", "welcome", "createRed", "createBlack")(w.screen) then ""
    else if w.session.isEmpty then bookName(book)
    else
      val scope = w.reviewBooks.filter(_.cards.nonEmpty)
      if scope.size == 1 then bookName(scope.head)
      else
        scope.map(_.folder).distinct match
          case Vector(name) if name.nonEmpty => name
          case _ => t("repertoires")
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
      "context" -> context,
      "actions" -> actions,
      "info" -> info.filter(_.nonEmpty)
    )
  private def trailJson(line: Trail) = line.zipWithIndex.map: (p, idx) =>
    val moveNum = idx / 2 + 1
    val chip = if idx % 2 == 0 then s"$moveNum. ${label(p)}" else s"$moveNum... ${label(p)}"
    Json.obj("ply" -> (idx + 1), "move" -> p.move, "notation" -> label(p), "chip" -> chip, "fen" -> p.fen)

  private def route(line: Trail) = Json.obj(
    "moves" -> line.map(_.move).mkString(" "),
    "label" -> line
      .grouped(2)
      .zipWithIndex
      .map((pair, i) => s"${i + 1}. ${pair.map(label).mkString(" ")}")
      .mkString(" ")
  )

  private def previews(moves: Vector[String]) =
    moves.distinct.map(move => move -> Position.play(fen, move)).toMap

  private def guidance(cov: Coverage, moves: Map[String, Ply]) =
    val branches = cov.branches(path)
    val saved = book.from.getOrElse(key, Vector.empty).map(_.answer.move).toSet
    val rows = moves.toVector.flatMap: (move, ply) =>
      val id = key + ":" + move
      val child = Position.key(ply.fen)
      val rejoins = !saved(move) && !book.excluded(id) && book.from
        .getOrElse(child, Vector.empty)
        .exists(d => !book.paused(d.id) && !book.excluded(d.id))
      val progress = branches
        .get(move)
        .map: c =>
          val gaps = c.gaps.map(g => route(g.path) ++ Json.obj("frequency" -> frequency(g.chance)))
          Json.obj(
            "percent" -> Option.unless(c.unknown > 0)(c.percent),
            "unknown" -> Option.when(c.unknown > 0)(t("noBookEvidence", c.unknown)),
            "gaps" -> gaps,
            "caption" -> t("gapCount", gaps.size)
          )
      Option.when(rejoins || progress.nonEmpty)(
        move -> Json.obj("rejoins" -> rejoins, "progress" -> progress)
      )
    val orders = book.otherOrders(path)
    val currentMoves = path.map(_.move)
    val activeGap = own && path.nonEmpty && cov.visits.exists(v => v.gap.nonEmpty && v.path == currentMoves)
    Json.obj(
      "guide" -> Json.obj(
        "rows" -> JsObject(rows),
        "orders" -> orders.map(route),
        "here" -> route(path),
        "gap" -> Option.when(activeGap)(t("gapPrompt", label(path.last))),
        "rejoin" -> t("rejoinsLine"),
        "coverage" -> t("coverageShort"),
        "transposition" -> t("transposition"),
        "shared" -> t("transposed"),
        "back" -> t("backToGaps"),
        "help" -> t("gapHelp")
      )
    )

  private def board(
      trail: Trail,
      side: String,
      interactive: Boolean = false,
      arrow: Option[String] = None,
      origin: String = Position.root,
      hintSquare: Option[String] = None
  ) =
    val current = trail.lastOption.fold(origin)(_.fen)
    Json.obj(
      "board" -> Json.obj(
        "fen" -> current,
        "side" -> side,
        "lastMove" -> trail.lastOption.map(_.move),
        "arrow" -> arrow,
        "hintSquare" -> hintSquare,
        "legal" -> (if interactive then Position.state(current).legalMoves.map(_.value)
                    else Vector.empty[String]),
        "opening" -> trailName(trail),
        "trail" -> trail
          .grouped(2)
          .zipWithIndex
          .map((pair, i) => s"${i + 1}. ${pair.map(label).mkString(" ")}")
          .mkString(" "),
        "steps" -> Option.when(w.session.isDefined)(trailJson(trail)),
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

  def render(studio: Boolean): Fu[JsObject] =
    if studio then renderStudio() else content()

  private def renderStudio(): Fu[JsObject] =
    for
      result <-
        if w.screen == "build" then
          fuccess(board(path, book.side, true) ++ page(t("build"), "", Vector.empty))
        else content()
      studio <- studioData()
    yield
      val withBoard = if result.keys.contains("board") then result else result ++ board(path, book.side)
      val fillAdvance = Option.when(w.fill.exists(f => f.running && f.pending.nonEmpty))("fillStep")
      val withAdvance =
        if withBoard.keys.contains("advance") || fillAdvance.isEmpty then withBoard
        else withBoard ++ Json.obj("advance" -> fillAdvance)
      withAdvance ++ studio

  private lazy val modelExamples = examples(fen)

  private def studioData(): Fu[JsObject] =
    val practiceScreens =
      Set("review", "lead", "feedback", "reviewDetails", "results", "bonus", "bonusPlayed", "bonusEmpty")
    val modelScreens = Set("model", "modelPlay")
    val mode =
      if practiceScreens(w.screen) then "practice"
      else if modelScreens(w.screen) then "model"
      else "studio"
    val bookSummariesF = Future.traverse(w.books): b =>
      val covF = if b.allLines.isEmpty then fuccess(Coverage(0, Vector.empty, 0)) else coverageFor(b)
      covF.map(c => (b, c))
    val countsF = lookup(fen)
    val recentF = recent.fold(fuccess(Vector.empty[FinishedOpening]))(_.apply())
    val modelListF = if w.screen == "model" then modelExamples else fuccess(Vector.empty[(String, String)])
    for
      bookSummaries <- bookSummariesF
      counts <- countsF
      recentGames <- recentF
      modelList <- modelListF
    yield
      val activeCov = bookSummaries.find(_._1.id == book.id).map(_._2).getOrElse(Coverage(0, Vector.empty, 0))
      val activeCards = book.cards
      val activeMast = mastery(activeCards)
      val activeDue = due(activeCards)
      val reviewedToday =
        w.memory.values.count(m =>
          Math.floorDiv(m.last, Scheduling.day) == Math.floorDiv(now, Scheduling.day)
        )
      val dueGlobal = due(w.cards)
      val recommendedGlobal = Scheduling.pick(w, w.cards, "daily", now).size
      val weakGlobal = w.cards.count(c => w.memory.get(c.id).exists(_.lapses > 0))
      val earlyGlobal = Scheduling.pick(w, w.cards, "early", now).size
      val streakCount = Scheduling.streak(w, now)

      def sideJson(side: String): JsObject =
        val sBooks = bookSummaries.filter(_._1.side == side)
        val folderList = w.folders
          .getOrElse(side, Vector.empty)
          .map: fname =>
            val fid = side + ":" + fname
            Json.obj(
              "name" -> fname,
              "id" -> fid,
              "expanded" -> !w.collapsedFolders(fid)
            )
        val bookRows = sBooks.map: (b, cov) =>
          val bCards = b.cards
          val prepared = cov.answered > 0 && cov.gaps.isEmpty && cov.unknown == 0
          val mast = mastery(bCards)
          val pct = if prepared then mast else cov.percent
          val bDue = due(bCards)
          Json.obj(
            "id" -> b.id,
            "side" -> b.side,
            "name" -> bookName(b),
            "rawName" -> b.name,
            "folder" -> b.folder,
            "coverage" -> cov.percent,
            "mastery" -> mast,
            "percent" -> pct,
            "tone" -> (if prepared then "mastery" else "coverage"),
            "prepared" -> prepared,
            "due" -> bDue,
            "dueText" -> (if bDue > 0 then t("dueShort", bDue) else ""),
            "savedMoves" -> bCards.size,
            "detail" -> t(if prepared then "masteredPercent" else "preparedPercent", pct)
          )
        Json.obj(
          "side" -> side,
          "shortName" -> t(side + "Side"),
          "tabLabel" -> t(side + "Tab", sBooks.size),
          "count" -> sBooks.size,
          "folders" -> folderList,
          "books" -> bookRows
        )

      val legal = Position.state(fen).legalMoves.map(_.value)
      val savedDecisions = book.from
        .getOrElse(key, Vector.empty)
        .distinctBy(_.answer.move)
        .filter(d => legal.contains(d.answer.move))
      val savedMovesSet = savedDecisions.map(_.answer.move).toSet

      def moveResultsJson(move: String): (Int, Option[JsObject]) =
        val (red, draws, black) = counts.outcomes.getOrElse(move, (0, 0, 0))
        val sampleCount = red + draws + black
        val share = if counts.total > 0 then ((sampleCount * 100d) / counts.total).round.toInt else 0
        val resObj = Option.when(counts.total > 0 && sampleCount > 0)(
          Json.obj(
            "red" -> red,
            "draws" -> draws,
            "black" -> black,
            "total" -> counts.total,
            "sample" -> t("counts", sampleCount, counts.total),
            "description" -> t("outcomes", red, draws, black)
          )
        )
        (share, resObj)

      val rawCandidateMoves = (counts.moves.map(_._1) ++ legal).distinct.filter(legal.contains)
      val candidatePool = if own then rawCandidateMoves.filterNot(savedMovesSet) else rawCandidateMoves
      val defaultLimit = if own && savedDecisions.nonEmpty then 4 else 6
      val visibleCandidates = if w.more then candidatePool else candidatePool.take(defaultLimit)
      val preview = previews(savedMovesSet.toVector ++ visibleCandidates)
      val savedJson = savedDecisions.map: d =>
        val uci = d.answer.move
        val ply = preview(uci)
        val idea = OpeningIdeas(fen, uci)
        val branchCards =
          (book.cardsFrom(Position.key(ply.fen)) ++ Option.when(own && book.cards.exists(_.id == d.id))(d))
            .distinctBy(_.id)
        val (share, resObj) = moveResultsJson(uci)
        val childKey = Position.key(ply.fen)
        val covered =
          if own then !book.paused(key + ":" + uci)
          else book.from.getOrElse(childKey, Vector.empty).exists(cd => !book.paused(cd.id))
        Json.obj(
          "move" -> uci,
          "notation" -> label(ply),
          "name" -> idea.map(k => t(k + "Name")),
          "idea" -> idea.map(k => t(k + "Idea")),
          "previewFen" -> ply.fen,
          "paused" -> book.paused(key + ":" + uci),
          "excluded" -> book.excluded(key + ":" + uci),
          "mastery" -> mastery(branchCards),
          "due" -> due(branchCards),
          "nextText" -> next(branchCards),
          "share" -> share,
          "covered" -> covered,
          "results" -> resObj
        )

      val chance = book.chance(path)

      val candidatesJson = visibleCandidates.map: uci =>
        val ply = preview(uci)
        val idea = OpeningIdeas(fen, uci)
        val (share, resObj) = moveResultsJson(uci)
        val relFreq = counts.fraction(uci)
        val childChance = chance * relFreq
        val childKey = Position.key(ply.fen)
        val isExcluded = book.excluded(key + ":" + uci)
        val isCovered =
          if own then savedMovesSet(uci) && !book.paused(key + ":" + uci)
          else book.from.getOrElse(childKey, Vector.empty).exists(cd => !book.paused(cd.id))
        val isGap = !own && !isExcluded && !isCovered && childChance + 1e-10 >= 1d / book.goal
        Json.obj(
          "move" -> uci,
          "notation" -> label(ply),
          "name" -> idea.map(k => t(k + "Name")),
          "idea" -> idea.map(k => t(k + "Idea")),
          "previewFen" -> ply.fen,
          "saved" -> savedMovesSet(uci),
          "paused" -> book.paused(key + ":" + uci),
          "excluded" -> isExcluded,
          "covered" -> isCovered,
          "gap" -> isGap,
          "share" -> share,
          "encounterText" -> (if own then "" else frequency(childChance)),
          "results" -> resObj
        )

      val sideGames = recentGames.filter(_.side == book.side)
      val gameRows = sideGames.map: g =>
        val opponent = if g.opponent.isEmpty then t("anonymousOpponent") else g.opponent
        g.departure(book) match
          case Some(d) =>
            Json.obj(
              "id" -> g.id,
              "opponent" -> opponent,
              "departed" -> true,
              "move" -> label(d.answer),
              "ply" -> (d.path.size / 2 + 1),
              "detail" -> t("gameDeparture", d.path.size / 2 + 1, label(d.answer))
            )
          case None =>
            Json.obj(
              "id" -> g.id,
              "opponent" -> opponent,
              "departed" -> false,
              "detail" -> t("gameMatched")
            )
      val deviationCount = gameRows.count(row => (row \ "departed").as[Boolean])

      val branchCardsHere = book.cardsFrom(key)
      val sideToMove = Position.side(fen)
      val turnHeader = Vector(
        Some(t(if sideToMove == "red" then "redToMove" else "blackToMove")),
        Some(t("moveNumberLabel", path.size / 2 + 1)),
        trailName(path)
      ).flatten.mkString(" · ")
      val encounterLine =
        if path.isEmpty then t("encounteredStart")
        else if chance <= 0 then t("noGames")
        else t("encounteredRoot", (1d / chance).round.max(1))

      val fillJson = w.fill.fold(Json.obj("active" -> false)): f =>
        val pct = (100d * f.processed / (f.processed + f.pending.size).max(1)).round.toInt
        Json.obj(
          "active" -> true,
          "running" -> f.running,
          "processed" -> f.processed,
          "drafts" -> f.drafts.size,
          "pending" -> f.pending.size,
          "percent" -> pct,
          "done" -> f.pending.isEmpty,
          "progressText" -> t("fillProgress", f.processed, f.drafts.size, f.pending.size)
        )

      val data = Json.obj(
        "mode" -> mode,
        "activeBookId" -> book.id,
        "activeSide" -> book.side,
        "activeSideLabel" -> t(book.side + "Side"),
        "activeFolder" -> book.folder,
        "activeBookName" -> bookName(book),
        "activeRawName" -> book.name,
        "coverage" -> activeCov.percent,
        "mastery" -> activeMast,
        "savedMovesCount" -> activeCards.size,
        "dueInBook" -> activeDue,
        "dueInBranch" -> due(branchCardsHere),
        "branchCardsCount" -> branchCardsHere.size,
        "gapCount" -> activeCov.gaps.size,
        "unknownBranches" -> activeCov.unknown,
        "studioLegal" -> (if mode == "studio" then legal else Vector.empty[String]),
        "daily" -> Json.obj(
          "reviewedToday" -> reviewedToday,
          "dailyGoal" -> w.dailyGoal,
          "goalProgressText" -> t("dailyGoalProgress", reviewedToday, w.dailyGoal),
          "streak" -> streakCount,
          "streakShort" -> t("streakShort", streakCount),
          "dueGlobal" -> dueGlobal,
          "recommendedGlobal" -> recommendedGlobal,
          "weakGlobal" -> weakGlobal,
          "earlyGlobal" -> earlyGlobal,
          "totalGlobal" -> w.cards.size,
          "ctaText" -> (if dueGlobal > 0 then t("practiceDueCta", dueGlobal) else t("practiceCaughtUpCta"))
        ),
        "sides" -> Json.obj(
          "red" -> sideJson("red"),
          "black" -> sideJson("black")
        ),
        "trail" -> trailJson(path),
        "position" -> Json.obj(
          "fen" -> fen,
          "sideToMove" -> sideToMove,
          "ownTurn" -> own,
          "moveNumber" -> (path.size / 2 + 1),
          "turnHeader" -> turnHeader,
          "opening" -> trailName(path),
          "encounterText" -> encounterLine,
          "opponentHint" -> (if !own then t("opponentTurnHint") else ""),
          "belowGoal" -> (path.nonEmpty && chance > 0 && chance < 1d / book.goal),
          "belowGoalText" -> t("threshold", book.goal),
          "noMasterData" -> (counts.total == 0),
          "noMasterDataText" -> t("noData"),
          "note" -> note
        ),
        "savedAtPosition" -> savedJson,
        "candidates" -> candidatesJson,
        "hiddenCandidatesCount" -> (candidatePool.size - visibleCandidates.size).max(0),
        "moreExpanded" -> w.more,
        "moreLabel" -> (if w.more then t("fewer")
                        else t("showMoreMovesCount", (candidatePool.size - visibleCandidates.size).max(0))),
        "settings" -> Json.obj(
          "goal" -> book.goal,
          "goalOptions" -> Vector(50, 100, 150, 300, 500).map(n =>
            Json.obj("value" -> n, "label" -> t("coverageGoal", n))
          ),
          "dailyGoal" -> w.dailyGoal,
          "dailyOptions" -> Vector(10, 20, 50).map(n =>
            Json.obj("value" -> n, "label" -> t("dailyCount", n))
          ),
          "practicePath" -> w.practicePath,
          "practicePathOptions" -> Vector("autoReplay", "individual", "once", "whole").map(k =>
            Json.obj("value" -> k, "label" -> t(k))
          ),
          "feedbackMode" -> w.feedbackMode,
          "feedbackModeOptions" -> Vector("auto", "miss", "notes", "always").map(k =>
            Json.obj("value" -> k, "label" -> t(k))
          ),
          "generatedCount" -> book.generated.size
        ),
        "starters" -> OpeningIdeas
          .startersFor(book.side)
          .map((id, _, k) => Json.obj("id" -> id, "name" -> t(k + "Name"), "idea" -> t(k + "Idea"))),
        "games" -> Json.obj(
          "signedIn" -> recent.isDefined,
          "deviationCount" -> deviationCount,
          "tabLabel" -> t("gamesTab", if recent.isDefined then deviationCount else 0),
          "deviationsLabel" -> t("deviationsCount", deviationCount),
          "items" -> gameRows
        ),
        "fill" -> fillJson,
        "modelList" -> modelList.map((id, players) => Json.obj("id" -> id, "players" -> players)),
        "i18n" -> Json.obj(
          "title" -> t("title"),
          "dailyPractice" -> t("dailyPractice"),
          "repertoires" -> t("repertoires"),
          "newShort" -> t("newShort"),
          "newFolder" -> t("newFolder"),
          "addBook" -> t("addBook"),
          "addFolder" -> t("addFolder"),
          "noFolderRoot" -> t("noFolderRoot"),
          "renameAction" -> t("renameAction"),
          "renameFolder" -> t("renameFolder"),
          "moveToFolder" -> t("moveToFolder"),
          "deleteRepertoire" -> t("deleteRepertoire"),
          "deleteRepertoireConfirm" -> t("deleteRepertoireConfirm", bookName(book)),
          "deleteFolder" -> t("deleteFolder"),
          "deleteFolderKeep" -> t("deleteFolderKeep"),
          "deleteFolderAll" -> t("deleteFolderAll"),
          "practice" -> t("practice"),
          "practiceFolder" -> t("practiceFolder"),
          "practiceHere" -> t("practiceHere"),
          "starterTemplates" -> t("starterTemplates"),
          "libraryText" -> t("libraryText"),
          "copy" -> t("copy"),
          "sync" -> t("sync"),
          "coverageShort" -> t("coverageShort"),
          "masteryShort" -> t("masteryShort"),
          "goToGap" -> t("gap"),
          "allGapsCovered" -> t("allGapsCovered", book.goal),
          "startChip" -> t("startChip"),
          "analysisShort" -> t("analysisShort"),
          "sparBotShort" -> t("sparBotShort"),
          "masterGamesShort" -> t("masterGamesShort"),
          "buildExploreTab" -> t("buildExploreTab"),
          "practiceBranchTab" -> t("practiceBranchTab"),
          "autoSaved" -> t("autoSaved"),
          "inYourRepertoire" -> t("inYourRepertoireCount", savedJson.size),
          "masterCandidates" -> t("masterCandidates"),
          "wdlStats" -> t("wdlStats"),
          "addMoveShort" -> t("addMoveShort"),
          "coveredBadge" -> t("coveredBadge"),
          "gapBadge" -> t("gapBadge"),
          "autofillBranch" -> t("autofillBranch"),
          "autofill" -> t("autofill"),
          "fillHelp" -> t("fillHelp"),
          "fillStep" -> t("fillStep"),
          "pause" -> t("pause"),
          "resume" -> t("resume"),
          "discard" -> t("discard"),
          "deleteMoveBranch" -> t("deleteMoveBranch"),
          "note" -> t("note"),
          "exitPractice" -> t("exitPractice"),
          "editInStudio" -> t("editInStudio"),
          "editInStudioConfirm" -> t("editInStudioConfirm"),
          "backToStudio" -> t("backToStudio"),
          "settings" -> t("settings"),
          "repertoireSettings" -> t("repertoireSettings"),
          "globalPracticeSettings" -> t("globalPracticeSettings"),
          "name" -> t("name"),
          "folder" -> t("folder"),
          "targetCoverage" -> t("targetCoverage"),
          "dailyTarget" -> t("dailyTarget"),
          "practicePath" -> t("practicePath"),
          "feedbackMode" -> t("feedbackMode"),
          "removeFill" -> t("removeFill"),
          "removeFillHelp" -> t("removeFillHelp"),
          "flipBoard" -> t("flipBoard"),
          "toggleSidebar" -> t("toggleSidebar"),
          "cancel" -> t("cancel"),
          "emptyStudioHint" -> t("emptyStudioHint"),
          "daily" -> t("daily"),
          "due" -> t("due"),
          "weak" -> t("weak"),
          "early" -> t("early"),
          "all" -> t("all"),
          "exclude" -> t("exclude"),
          "restore" -> t("restore"),
          "disable" -> t("disable"),
          "enable" -> t("enable"),
          "pausedMove" -> t("pausedMove"),
          "excluded" -> t("excluded"),
          "compareGames" -> t("compareGames"),
          "noFinishedGames" -> t("noFinishedGames"),
          "noModel" -> t("noModel"),
          "source" -> source
        )
      )

      val guide = if mode == "studio" then guidance(activeCov, preview)
      else Json.obj()
      Json.obj("studio" -> data) ++ guide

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
      modelExamples.map: games =>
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
        if !w.guided then coverageFor(book).map(c => Some(c)) else fuccess(None)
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

  private def build(counts: Counts, completion: Option[Coverage]): JsObject =
    val saved = book.from.getOrElse(key, Vector.empty)
    val legal = Position.state(fen).legalMoves.map(_.value)
    val candidates = (saved.map(_.answer.move) ++ counts.moves.map(_._1)).distinct.filter(legal.contains)
    val showSaved = !w.guided && own && saved.nonEmpty && !w.more
    val rows = if showSaved then saved.map(_.answer.move).distinct
    else if w.more then candidates
    else candidates.take(if w.guided && path.isEmpty then 4 else if w.guided then 5 else 6)
    val preview = previews(rows)
    val options = rows.flatMap: move =>
      val ply = preview(move)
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
      if !w.guided && path.isEmpty then t("gapHelp") else ""
    )
    page(
      if w.guided then t("buildFirst") else if path.isEmpty && own then t("build") else intro,
      if w.guided then intro else "",
      completion
        .filter(_ => path.isEmpty)
        .map(n =>
          meter("coverageCaption", n.percent, "coverage") ++ accessory(button("autofill", "autofill"))
        )
        .toVector ++ Vector(
        heading(if showSaved then "savedMove" else "candidates") ++ accessory(
          button("stats", if w.statistics then "hideStats" else "stats", w.statistics.toString)
        )
      ) ++
        options ++ auxiliary.result() ++ Option
          .when(!w.guided && path.nonEmpty)(button("autofill", "autofill")),
      facts
    ) ++ board(path, book.side, true) ++ completion.fold(Json.obj())(
      guidance(_, preview)
    )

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
        w.reviewBooks.flatMap(_.notes.get(card.position)).distinct
      ) ++ board(card.path :+ card.answer, Position.side(card.fen))
    case "reviewDetails" =>
      val item = w.byId(w.session.get.queue.head)
      page(
        t("details"),
        trailName(item.path).getOrElse(""),
        Vector(primary("resumeReview", "resumeReview"), a("analysis", t("analysis"), item.fen)),
        w.reviewBooks.flatMap(_.notes.get(item.position)).distinct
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
      val correct = s.correct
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
        ) ++ Vector(a("", t("practicePath"), "", kind = "heading")) ++ Vector(
          "autoReplay",
          "individual",
          "whole",
          "once"
        )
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
    val question = Review(w)
    val s = question.session
    val item = question.expected
    val show = question.demonstration
    val reveal = show || s.assist >= 2
    val idea = OpeningIdeas(item.fen, item.answer.move)
    val hint =
      idea.map(k => t(k + "Idea")).orElse(w.reviewBooks.flatMap(_.notes.get(item.position)).headOption)
    val body = if show then t("showFirst", label(item.answer))
    else if reveal then t("playShown", label(item.answer))
    else if question.retry then t("retryReply")
    else if question.replies.size > 1 && (question.focused || s.assist > 0) then
      idea.fold(t("selectedReply"))(k => t("focusedReply", t(k + "Name")))
    else if question.played.nonEmpty then
      t("anotherReply", question.played.map(d => label(d.answer)).mkString(", "))
    else if question.replies.size > 1 then t("chooseReply", question.replies.size)
    else t("yourMove")
    val hintSquare = Option.when(s.assist == 1 && !reveal)(Xiangqi.Uci.unsafe(item.answer.move).orig.toString)
    val actions = if reveal then Vector.empty
    else if s.assist == 1 then Vector(button("reveal", "reveal"))
    else Vector(primary("hint", "hint"))
    page(
      t("practice"),
      body,
      actions ++ Vector(button("inspectReview", "details"), home),
      Vector(if s.feedback.nonEmpty then t(s.feedback) else "")
    ) ++ Json.obj(
      "hintHelp" -> Option.when(!reveal && s.assist == 0)(t("hintHelp")),
      "replay" -> Option.when(item.path.nonEmpty)(
        Json.obj(
          "root" -> Position.root,
          "label" -> t("replayLine"),
          "skip" -> t("skip"),
          "auto" -> (w.practicePath == "autoReplay" && !s.tutorial),
          "newLine" -> t("newLine")
        )
      ),
      "counters" -> Vector(
        ("due", s.queue.size, "remainingCount"),
        ("correct", s.correct, "correctCount"),
        ("missed", s.missed.size, "missedCount")
      ).map((icon, value, key) => Json.obj("icon" -> icon, "value" -> value, "text" -> t(key, value))),
      "recall" -> Json.obj(
        "notation" -> (s"${item.path.size / 2 + 1}. " + (if reveal then label(item.answer) else "___")),
        "name" -> Option.when(reveal)(idea.map(k => t(k + "Name"))).flatten,
        "detail" -> Option.when(reveal)(hint).flatten
      )
    ) ++ board(
      item.path,
      Position.side(item.fen),
      true,
      Option.when(reveal)(item.answer.move),
      hintSquare = hintSquare
    )
