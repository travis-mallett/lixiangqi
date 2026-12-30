package lila.app
package mashup

import java.net.URLEncoder
import java.nio.charset.StandardCharsets.UTF_8
import play.api.libs.json.{ JsValue, Json }
import play.api.libs.ws.{ JsonBodyReadables, JsonBodyWritables, StandaloneWSClient }

import lila.bookmark.{ Preview, Target }
import lila.core.i18n.I18nKey as trans
import lila.core.id.PuzzleId
import lila.threeKingdoms.PositionCodec
import lila.xiangqi.{ GameVariant, UciPath, Xiangqi }

/** Resolve the current authorized view on both save and read. No client-provided titles, links or previews.
  * Resolving a position also requires access to its source, if it has one.
  */
final class BookmarkTargets(env: Env, ws: StandaloneWSClient)(using Executor):
  import BookmarkTargets.*
  export BookmarkTargets.valid

  private val explorer = env.config.get[String]("explorer.internal_endpoint").stripSuffix("/")

  def resolve(targets: List[Target])(using ctx: Context, me: Me): Fu[Map[Target, Preview]] =
    val requested = targets.distinct.filter(valid)
    val refs = requested.flatMap(t => if t.kind == "position" then original(t) else Some(t)).distinct
    val byKind = refs.groupBy(_.kind).withDefaultValue(Nil)
    val games = gamePreviews(byKind("game"))
    val puzzles = puzzlePreviews(byKind("puzzle"))
    val studies = studyPreviews(byKind("study") ++ byKind("chapter"))
    val articles = articlePreviews(byKind("article"))
    val catalog = catalogPreviews(byKind("pro"))
    for
      g <- games
      p <- puzzles
      s <- studies
      a <- articles
      c <- catalog
    yield
      val sources = g ++ p ++ s ++ a ++ c
      requested
        .flatMap: target =>
          if target.kind != "position" then sources.get(target).map(target -> _)
          else
            val label =
              if target.source.contains("explorer") then trans.site.openingExplorer.txt()
              else trans.site.analysis.txt()
            positionPreview(target, sources, label).map(target -> _)
        .toMap

  private def gamePreviews(refs: List[Target])(using Context, Me): Fu[Map[Target, Preview]] =
    refs.nonEmpty.so:
      val ids = refs.map(t => GameId(t.ref))
      val viewer = summon[Me].userId
      def playerName(userId: Option[UserId], ai: Option[Int], name: Option[String] = None) =
        userId
          .map(id => env.user.lightUserApi.syncFallback(id).name.value)
          .orElse(name)
          .getOrElse(ai.fold(trans.site.anonymous.txt())(level => s"${trans.site.computer.txt()} $level"))
      for
        duels <- env.game.gameRepo.previews(ids)
        found = duels.map(_.game.id).toSet
        triples <- env.threeKingdoms.repo.previews(ids.filterNot(found))
        visible <- env.bookmark.visibility.filter(viewer, duels): row =>
          if row.isBeingPlayed then row.game.players.flatMap(_.userId) else Nil
        _ <- env.user.lightUserApi.preloadMany(
          visible.flatMap(_.game.players.flatMap(_.userId)) ++ triples.flatMap(_.seats.flatMap(_.userId))
        )
      yield
        val games = visible.flatMap: row =>
          val id = row.game.id.value
          val players = row.game.players.map(p => playerName(p.userId, p.aiLevel, row.names(p.color)))
          Xiangqi.Fen
            .board(row.fen)
            .map: board =>
              Target("game", id) -> Preview(
                players.mkString(" – "),
                s"/$id",
                Some(row.fen),
                Some(board.variant.key)
              )
        val kingdoms = triples.map: game =>
          val id = game.id.value
          val players = game.seats.map(s => playerName(s.userId, s.aiLevel))
          Target("game", id) -> Preview(
            players.mkString(" – "),
            s"/three-kingdoms/game/$id",
            Some(PositionCodec.write(game.position)),
            Some(GameVariant.ThreeKingdoms.key)
          )
        (games ++ kingdoms).toMap

  private def puzzlePreviews(refs: List[Target])(using ctx: Context): Fu[Map[Target, Preview]] =
    (refs.nonEmpty && !ctx.isBot).so:
      env.puzzle.api.puzzle
        .findMany(refs.map(t => PuzzleId(t.ref)))
        .map: puzzles =>
          puzzles
            .flatMap: puzzle =>
              val title = trans.puzzle.puzzleId.txt(s"#${puzzle.id.value}")
              puzzlePreview(puzzle, title).map(Target("puzzle", puzzle.id.value) -> _)
            .toMap

  private def studyPreviews(refs: List[Target])(using me: Me): Fu[Map[Target, Preview]] =
    def studyId(t: Target) = StudyId(t.ref.take(8))
    for
      studies <- refs.nonEmpty.so(env.study.studyRepo.byOrderedIds(refs.map(studyId).distinct))
      allowed = studies.filter(_.canView(Some(me.userId))).map(s => s.id -> s).toMap
      items = refs.flatMap: t =>
        allowed
          .get(studyId(t))
          .map: study =>
            val chapterId =
              if t.kind == "chapter" then StudyChapterId(t.ref.drop(9))
              else study.position.chapterId
            (t, study, chapterId)
      chapters <- env.study.chapterRepo.previews(items.map((_, study, id) => study.id -> id).distinct)
    yield items
      .flatMap: (t, study, chapterId) =>
        studyPreview(t, study.name.value, chapters.get(study.id -> chapterId)).map(t -> _)
      .toMap

  private def articlePreviews(refs: List[Target])(using ctx: Context): Fu[Map[Target, Preview]] =
    env.ublog.api
      .publishedPreviews(refs.map(t => UblogPostId(t.ref)))
      .map: posts =>
        posts
          .map: post =>
            val edition = post.forLanguage(ctx.lang.code)
            val url = lila.ublog.UblogTranslation.urlOf(post, edition.editionLanguage).url
            Target("article", post.id.value) -> Preview(edition.title, url)
          .toMap

  private def catalogPreviews(refs: List[Target]): Fu[Map[Target, Preview]] = refs.nonEmpty.so:
    import JsonBodyReadables.*, JsonBodyWritables.*
    val games = refs.map(t => Json.obj("id" -> t.ref, "database" -> t.database))
    ws.url(s"$explorer/games/previews")
      .withRequestTimeout(3.seconds)
      .post(Json.obj("games" -> games))
      .map: response =>
        val rows = Option
          .when(response.status == 200)(response.body[JsValue])
          .flatMap(json => (json \ "games").asOpt[List[JsValue]])
          .getOrElse(Nil)
        refs
          .zip(rows)
          .flatMap: (t, row) =>
            for
              id <- (row \ "id").asOpt[String].filter(catalogId.matches)
              variant <- (row \ "variant").asOpt[String].flatMap(GameVariant.fromKey(_).toOption)
            yield
              val players = List("red", "black").flatMap(k => (row \ k).asOpt[String].filter(_.nonEmpty))
              val date = (row \ "date").asOpt[String].filter(_.nonEmpty).map(d => s" · $d").getOrElse("")
              val title = if players.isEmpty then id else players.mkString(" – ") + date
              val fen = (row \ "fen").asOpt[String].filter(_.nonEmpty).getOrElse(variant.startFen)
              t -> Preview(title, s"/analysis?game=${encode(id)}", Some(fen), Some(variant.key))
          .toMap
      .recover:
        case _: java.io.IOException | _: java.util.concurrent.TimeoutException => Map.empty

object BookmarkTargets:
  private val catalogId = """[a-zA-Z0-9:_-]{1,160}""".r
  private val databaseId = """[a-zA-Z0-9_.-]{1,100}""".r
  private val id8 = """\w{8}""".r
  private val chapterRef = """\w{8}/\w{8}""".r
  private val puzzleId = """[a-zA-Z0-9]{5}""".r

  private def encode(text: String): String = URLEncoder.encode(text, UTF_8)

  // Only the diagram at the start of the solver's turn. Never serialize line or playback.
  private[mashup] def puzzlePreview(puzzle: lila.puzzle.Puzzle, title: String): Option[Preview] =
    puzzle.stateAfterInitialMove.map: state =>
      Preview(title, s"/training/${puzzle.id.value}", Some(state.fen), Some(state.variant))

  private[mashup] def studyPreview(
      t: Target,
      name: String,
      chapter: Option[lila.study.ChapterRepo.Preview]
  ): Option[Preview] =
    val title = if t.kind == "study" then Some(name) else chapter.map(c => s"$name · ${c.name.value}")
    title.map: label =>
      val diagram = chapter.flatMap(c => Xiangqi.Fen.board(c.fen).map(b => c.fen -> b.variant.key))
      Preview(label, s"/study/${t.ref}", diagram.map(_._1), diagram.map(_._2))

  private def original(t: Target): Option[Target] =
    t.source.filterNot(s => s == "explorer" || s == "analysis").map(Target(_, t.ref, database = t.database))

  def valid(t: Target): Boolean =
    if t.kind == "position" then
      val context = t.source match
        case None | Some("analysis" | "explorer") => t.ref.isEmpty && t.database.isEmpty
        case Some("game" | "pro" | "study" | "chapter") => original(t).exists(valid)
        case _ => false
      val validPath = t.path.forall: path =>
        t.source.contains("chapter") && t.ply.isDefined && UciPath.from(path).isRight
      context && validPath && t.ply.forall(p => p >= 0 && p <= 100000) && t.fen.exists: fen =>
        t.variant
          .flatMap(GameVariant.fromKey(_).toOption)
          .exists:
            case GameVariant.ThreeKingdoms => PositionCodec.read(fen).isRight
            case variant =>
              fen.length <= 256 && fen == fen.trim && !fen.exists(_.isControl) &&
              !fen.contains("  ") && Xiangqi.Fen.board(fen).exists(_.variant == variant) &&
              fen.split(' ').lift(5).flatMap(_.toIntOption).exists(_ <= Int.MaxValue / 2)
    else
      t.path.isEmpty && t.fen.isEmpty && t.variant.isEmpty && t.source.isEmpty && t.ply.isEmpty && (t.kind match
        case "game" => t.database.isEmpty && GameId.validate(GameId(t.ref))
        case "article" | "study" => t.database.isEmpty && id8.matches(t.ref)
        case "chapter" => t.database.isEmpty && chapterRef.matches(t.ref)
        case "puzzle" => t.database.isEmpty && puzzleId.matches(t.ref)
        case "pro" => t.database.forall(databaseId.matches) && catalogId.matches(t.ref)
        case _ => false)

  /** The primary link always opens the immutable snapshot, even if the source line changes. An inaccessible
    * source suppresses the snapshot along with its identifying information.
    */
  private[mashup] def positionPreview(
      t: Target,
      sources: Map[Target, Preview],
      label: String
  ): Option[Preview] =
    for
      fen <- t.fen
      variant <- t.variant
      source <- original(t).traverse(sources.get)
      if source.forall(p => t.source.contains("study") || p.variant.contains(variant))
    yield
      val url =
        if variant == GameVariant.ThreeKingdoms.key then s"/analysis/threeKingdoms?position=${encode(fen)}"
        else
          val openExplorer = if t.source.contains("explorer") then "&explorer=1" else ""
          s"/analysis?variant=$variant&fen=${encode(fen)}$openExplorer"
      val title = source.fold(label)(_.title) + t.ply.fold("")(p => s" · #$p")
      // The Three Kingdoms game viewer does not navigate by URL fragment.
      val jump =
        if variant == GameVariant.ThreeKingdoms.key then ""
        else if t.source.contains("chapter") then
          val ply = t.ply.fold("")(n => s"&ply=$n")
          val path = t.path.fold("")(p => s"&path=${encode(p)}")
          s"#position=${encode(fen)}$ply$path"
        else t.ply.fold("")(n => s"#$n")
      val link = source.map(_.url + jump)
      Preview(title, url, t.fen, t.variant, link)
