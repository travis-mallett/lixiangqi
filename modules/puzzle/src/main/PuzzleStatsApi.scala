package lila.puzzle

import play.api.libs.json.{ JsArray, JsNumber, JsObject, Json }
import reactivemongo.api.bson.*

import lila.core.history.PuzzleObjective
import lila.core.i18n.I18nKey
import lila.core.perf.Perf
import lila.db.dsl.{ *, given }

case class WinRate(nb: Int, wins: Int):
  def nonEmpty: Boolean = nb > 0
  def percent: Int =
    if nb <= 0 then 0
    else math.round(wins * 100.0 / nb).toInt

  def add(win: Boolean): WinRate =
    copy(nb = nb + 1, wins = wins + (if win then 1 else 0))

object WinRate:
  val empty: WinRate = WinRate(0, 0)

case class UserPuzzleStats(
    matePerf: Option[Perf] = None,
    tacticPerf: Option[Perf] = None,
    mix: WinRate = WinRate.empty,
    themes: Map[String, WinRate] = Map.empty,
    categories: Map[String, WinRate] = Map.empty,
    sections: Map[String, WinRate] = Map.empty
):
  def themeWinRate(key: PuzzleTheme.Key): Option[WinRate] =
    if key == PuzzleTheme.mix.key then Option.when(mix.nonEmpty)(mix)
    else themes.get(key.value).filter(_.nonEmpty)

  def categoryWinRate(cat: I18nKey): Option[WinRate] =
    categories.get(PuzzleTheme.keyOf(cat)).filter(_.nonEmpty)

  def sectionWinRate(sec: I18nKey): Option[WinRate] =
    sections.get(PuzzleTheme.keyOf(sec)).filter(_.nonEmpty)

  def toWinRatesJson: JsObject =
    def encode(wr: WinRate) = JsArray(Seq(JsNumber(wr.nb), JsNumber(wr.wins)))
    def encodeMap(m: Map[String, WinRate]) =
      JsObject(m.iterator.filter(_._2.nonEmpty).map((k, v) => k -> encode(v)).toSeq)
    val base = Json.obj(
      "themes" -> encodeMap(themes),
      "categories" -> encodeMap(categories),
      "sections" -> encodeMap(sections)
    )
    if mix.nonEmpty then base + ("mix" -> encode(mix)) else base

object UserPuzzleStats:
  val empty: UserPuzzleStats = UserPuzzleStats()

final class PuzzleStatsApi(colls: PuzzleColls)(using Executor):

  lila.common.Bus.sub[lila.core.user.UserDelete]: del =>
    colls.userStats(_.delete.one($id(del.id)).void)

  def find(userId: UserId): Fu[UserPuzzleStats] =
    colls.userStats:
      _.byId[Bdoc](userId).map:
        _.fold(UserPuzzleStats.empty)(PuzzleStatsApi.readStats)

  // A single clock covers mate and tactic ratings on every platform. Reuse the
  // objective read and first-attempt write so no separate quota reservation can leak.
  private[puzzle] def ratingForSolve(
      userId: UserId,
      objective: PuzzleObjective,
      chargeAt: Option[Instant],
      db: reactivemongo.api.DB
  ): Fu[PuzzleStatsApi.Scoring] =
    import PuzzleStatsApi.*
    db.collection[Coll](colls.userStats.name.value)
      .one[Bdoc]($id(userId), $doc(objective.perfField -> true, paceField -> true))
      .map: doc =>
        val perf = doc.flatMap(readObjectivePerf(_, objective)).getOrElse(lila.rating.Perf.defaultPuzzle)
        val next = chargeAt.map(PuzzleSubmission.nextCredit(doc.flatMap(_.getAsOpt[Instant](paceField)), _))
        Scoring(objective, perf, next)

  private[puzzle] def recordSolve(
      userId: UserId,
      puzzleThemes: Set[PuzzleTheme.Key],
      win: PuzzleWin,
      scoring: Option[PuzzleStatsApi.Scoring],
      db: reactivemongo.api.DB
  ): Funit =
    import PuzzleStatsApi.*
    val incs = winRateIncrements(puzzleThemes, win.yes)
    val setOpt = scoring.map: update =>
      $set(update.objective.perfField -> writeStoredPerf(update.perf), paceField -> update.next)
    val update = $doc("$inc" -> $doc(incs)) ++ setOpt.getOrElse($empty)
    db.collection[Coll](colls.userStats.name.value).update.one($id(userId), update, upsert = true).void

object PuzzleStatsApi:
  private val paceField = "nextRatedAt"
  private[puzzle] case class Scoring(objective: PuzzleObjective, perf: Perf, next: Option[Instant])

  import lila.rating.Glicko.glickoHandler
  import lila.rating.Perf.perfHandler

  def winRateIncrements(puzzleThemes: Set[PuzzleTheme.Key], win: Boolean): List[(String, BSONInteger)] =
    val visible = puzzleThemes.filter(PuzzleTheme.visibleKeys)
    val categories = PuzzleTheme.matchingCategories(visible)
    val sections = PuzzleTheme.matchingSections(visible)
    val b = List.newBuilder[(String, BSONInteger)]
    def add(prefix: String): Unit =
      b += (s"$prefix.nb" -> $int(1))
      if win then b += (s"$prefix.w" -> $int(1))
    add("mix")
    visible.foreach(t => add(s"themes.${t.value}"))
    categories.foreach(c => add(s"categories.$c"))
    sections.foreach(s => add(s"sections.$s"))
    b.result()

  /** Writes a perf whose glicko.deviation is already evaluated at perf.latest (without reversing drift to
    * nowInstant).
    */
  def writeStoredPerf(perf: Perf): Bdoc =
    $doc(
      "gl" -> glickoHandler.writeTry(perf.glicko).get,
      "nb" -> $int(perf.nb),
      "re" -> Option.when(perf.recent.nonEmpty)(perf.recent),
      "la" -> perf.latest
    )

  def writeWinRate(wr: WinRate): Bdoc =
    $doc("nb" -> $int(wr.nb), "w" -> $int(wr.wins))

  def writeStats(userId: UserId, stats: UserPuzzleStats): Bdoc =
    def writeMap(m: Map[String, WinRate]): Option[Bdoc] =
      val entries = m.iterator.filter(_._2.nonEmpty).map((k, v) => k -> writeWinRate(v)).toList
      Option.when(entries.nonEmpty)($doc(entries))
    $doc(
      "_id" -> userId,
      PuzzleObjective.Mate.perfField -> stats.matePerf.filter(_.nb > 0).map(writeStoredPerf),
      PuzzleObjective.Tactic.perfField -> stats.tacticPerf.filter(_.nb > 0).map(writeStoredPerf),
      "mix" -> Option.when(stats.mix.nonEmpty)(writeWinRate(stats.mix)),
      "themes" -> writeMap(stats.themes),
      "categories" -> writeMap(stats.categories),
      "sections" -> writeMap(stats.sections)
    )

  def readObjectivePerf(doc: Bdoc, objective: PuzzleObjective): Option[Perf] =
    doc.child(objective.perfField).flatMap(perfHandler.readOpt)

  def readStoredPerfRaw(doc: Bdoc, objective: PuzzleObjective): Option[Perf] =
    doc
      .child(objective.perfField)
      .map: p =>
        Perf(
          glicko = p.getAsOpt[chess.rating.glicko.Glicko]("gl").getOrElse(lila.rating.Glicko.default),
          nb = p.getAsOpt[Int]("nb").getOrElse(0),
          recent = p.getAsOpt[List[chess.IntRating]]("re").getOrElse(Nil),
          latest = p.getAsOpt[Instant]("la")
        )

  def readStats(doc: Bdoc): UserPuzzleStats =
    def readWinRate(d: Bdoc): WinRate =
      WinRate(
        nb = d.getAsOpt[Int]("nb").getOrElse(0),
        wins = d.getAsOpt[Int]("w").getOrElse(0)
      )
    def readWinRateMap(field: String): Map[String, WinRate] =
      doc
        .child(field)
        .fold(Map.empty[String, WinRate]): child =>
          child.elements
            .collect:
              case BSONElement(k, d: BSONDocument) => k -> readWinRate(d)
            .toMap
    UserPuzzleStats(
      matePerf = readObjectivePerf(doc, PuzzleObjective.Mate),
      tacticPerf = readObjectivePerf(doc, PuzzleObjective.Tactic),
      mix = doc.child("mix").fold(WinRate.empty)(readWinRate),
      themes = readWinRateMap("themes"),
      categories = readWinRateMap("categories"),
      sections = readWinRateMap("sections")
    )
