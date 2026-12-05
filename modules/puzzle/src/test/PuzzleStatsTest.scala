package lila.puzzle

import java.time.Instant
import chess.rating.glicko.Glicko
import play.api.i18n.Lang
import reactivemongo.api.bson.BSONInteger

import lila.core.history.{ HistoryDays, PuzzleHistory, PuzzleObjective }
import lila.core.i18n.*
import lila.core.perf.Perf

class PuzzleStatsTest extends munit.FunSuite:

  private val translatorStub = new Translator:
    def to(lang: Lang) = Translate(this, lang)
    def toDefault = to(defaultLang)
    def duration(d: java.time.Duration, minutes: Option[Boolean], days: Boolean)(using Lang) = d.toString
    val txt = new TranslatorTxt:
      def literal(key: I18nKey, args: Seq[Any], lang: Lang) = s"${key.value} ${args.mkString(" ")}".trim
      def plural(key: I18nKey, count: lila.core.i18n.Count, args: Seq[Any], lang: Lang) =
        literal(key, args, lang)
    val frag = new TranslatorFrag:
      def literal(key: I18nKey, args: Seq[Matchable], lang: Lang) =
        scalatags.Text.RawFrag(txt.literal(key, args, lang))
      def plural(key: I18nKey, count: lila.core.i18n.Count, args: Seq[Matchable], lang: Lang) =
        literal(key, args, lang)

  test("section and category keys are unique and deduplicate multi-theme puzzles"):
    val sectionKeys = PuzzleTheme.categorized.map(s => PuzzleTheme.keyOf(s.name))
    assertEquals(sectionKeys.distinct, sectionKeys)
    assertEquals(sectionKeys, List("basicKills", "basicTactic", "mateThemes"))

    val categoryKeys = PuzzleTheme.categorized.flatMap(_.categories.map(c => PuzzleTheme.keyOf(c.name)))
    assertEquals(categoryKeys.distinct, categoryKeys)

    val themes = Set(
      PuzzleTheme.doubleChariotsMate.key,
      PuzzleTheme.throatCuttingMate.key,
      PuzzleTheme.mateIn2.key
    )
    assertEquals(PuzzleTheme.matchingCategories(themes), Set("chariotKillingMethods", "mateThemes"))
    assertEquals(PuzzleTheme.matchingSections(themes), Set("basicKills", "mateThemes"))

    val incs = PuzzleStatsApi.winRateIncrements(themes, win = true).toMap
    assertEquals(incs.get("mix.nb"), Some(BSONInteger(1)))
    assertEquals(incs.get("mix.w"), Some(BSONInteger(1)))
    assertEquals(incs.get("themes.doubleChariotsMate.nb"), Some(BSONInteger(1)))
    assertEquals(incs.get("themes.throatCuttingMate.nb"), Some(BSONInteger(1)))
    assertEquals(incs.get("categories.chariotKillingMethods.nb"), Some(BSONInteger(1)))
    assertEquals(incs.get("categories.chariotKillingMethods.w"), Some(BSONInteger(1)))
    assertEquals(incs.get("sections.basicKills.nb"), Some(BSONInteger(1)))
    assertEquals(incs.get("sections.mateThemes.nb"), Some(BSONInteger(1)))

    val lossIncs = PuzzleStatsApi.winRateIncrements(themes, win = false).toMap
    assertEquals(lossIncs.get("mix.nb"), Some(BSONInteger(1)))
    assertEquals(lossIncs.get("mix.w"), None)
    assertEquals(lossIncs.get("categories.chariotKillingMethods.w"), None)

  test("WinRate rounds percentages cleanly and UserPuzzleStats encodes compact JSON"):
    assertEquals(WinRate(0, 0).percent, 0)
    assertEquals(WinRate(3, 0).percent, 0)
    assertEquals(WinRate(29, 20).percent, 69)
    assertEquals(WinRate(3, 2).percent, 67)
    assertEquals(WinRate(4, 4).percent, 100)

    val stats = UserPuzzleStats(
      mix = WinRate(10, 7),
      themes = Map("doubleChariotsMate" -> WinRate(4, 4), "empty" -> WinRate(0, 0)),
      categories = Map("chariotKillingMethods" -> WinRate(10, 7)),
      sections = Map("basicKills" -> WinRate(10, 7))
    )
    val json = stats.toWinRatesJson
    assertEquals((json \ "mix").as[List[Int]], List(10, 7))
    assertEquals((json \ "themes" \ "doubleChariotsMate").as[List[Int]], List(4, 4))
    assert((json \ "themes" \ "empty").toOption.isEmpty)
    assertEquals((json \ "categories" \ "chariotKillingMethods").as[List[Int]], List(10, 7))
    assertEquals((json \ "sections" \ "basicKills").as[List[Int]], List(10, 7))

  test("PuzzleStatsMigration.replay splits checkmate vs tactic at puzzle level and deduplicates win rates"):
    val createdAt = Instant.parse("2026-01-01T00:00:00Z")
    val day1 = Instant.parse("2026-01-02T10:00:00Z")
    val day2 = Instant.parse("2026-01-05T10:00:00Z")
    val day3 = Instant.parse("2026-01-05T14:00:00Z")

    // Both p1 (mate) and p2 (tactic) share cannonChariotDiscoveredAttack, proving puzzle-level classification.
    val p1 = PuzzleStatsMigration.PuzzleSnapshot(
      id = PuzzleId("mate1"),
      objective = PuzzleObjective.Mate,
      themes = Set(PuzzleTheme.cannonChariotDiscoveredAttack.key, PuzzleTheme.doubleChariotsMate.key),
      glicko = Glicko(1500d, 60d, 0.06d),
      plays = 50
    )
    val p2 = PuzzleStatsMigration.PuzzleSnapshot(
      id = PuzzleId("tact1"),
      objective = PuzzleObjective.Tactic,
      themes = Set(PuzzleTheme.cannonChariotDiscoveredAttack.key),
      glicko = Glicko(1500d, 60d, 0.06d),
      plays = 50
    )
    val p3 = PuzzleStatsMigration.PuzzleSnapshot(
      id = PuzzleId("mate2"),
      objective = PuzzleObjective.Mate,
      themes = Set(PuzzleTheme.doubleChariotsMate.key, PuzzleTheme.throatCuttingMate.key),
      glicko = Glicko(1600d, 60d, 0.06d),
      plays = 50
    )
    val puzzles = Map(p1.id -> p1, p2.id -> p2, p3.id -> p3)
    val alice = UserId("alice")
    val casualUser = UserId("casual")
    val rounds = List(
      // Out of order on purpose to verify chronological sorting
      PuzzleStatsMigration
        .RoundSnapshot(alice, p3.id, firstWin = false, date = day3, angle = PuzzleAngle.mix),
      PuzzleStatsMigration.RoundSnapshot(alice, p1.id, firstWin = true, date = day1, angle = PuzzleAngle.mix),
      PuzzleStatsMigration.RoundSnapshot(alice, p2.id, firstWin = true, date = day2, angle = PuzzleAngle.mix),
      // Casual-only user: win rates backfilled, no mate/tactic rating created
      PuzzleStatsMigration.RoundSnapshot(
        casualUser,
        p1.id,
        firstWin = true,
        date = day1,
        angle = PuzzleAngle.mix
      ),
      // Ignored rounds
      PuzzleStatsMigration
        .RoundSnapshot(UserId.lichess, p1.id, firstWin = true, date = day1, angle = PuzzleAngle.mix),
      PuzzleStatsMigration
        .RoundSnapshot(UserId("deleted"), p1.id, firstWin = true, date = day1, angle = PuzzleAngle.mix),
      PuzzleStatsMigration.RoundSnapshot(
        alice,
        PuzzleId("gone1"),
        firstWin = true,
        date = day1,
        angle = PuzzleAngle.mix
      )
    )

    val summary = PuzzleStatsMigration.replay(
      puzzles = puzzles,
      userCreatedAt = Map(alice -> createdAt, casualUser -> createdAt),
      ratedUsers = Set(alice),
      rounds = rounds
    )

    assertEquals(summary.processedRounds, 4)
    assertEquals(summary.skippedLichessRounds, 1)
    assertEquals(summary.skippedDeletedUserRounds, 1)
    assertEquals(summary.skippedMissingPuzzleRounds, 1)

    val aliceRes = summary.users.find(_.userId == alice).get
    // Win rates: 3 rounds total (p1 win, p2 win, p3 loss)
    assertEquals(aliceRes.stats.mix, WinRate(3, 2))
    assertEquals(aliceRes.stats.themes("cannonChariotDiscoveredAttack"), WinRate(2, 2))
    assertEquals(aliceRes.stats.themes("doubleChariotsMate"), WinRate(2, 1))
    assertEquals(aliceRes.stats.themes("throatCuttingMate"), WinRate(1, 0))
    // p3 has BOTH doubleChariotsMate and throatCuttingMate -> chariotKillingMethods counted ONCE for p3!
    assertEquals(aliceRes.stats.categories("chariotKillingMethods"), WinRate(2, 1))
    assertEquals(aliceRes.stats.categories("otherNamedBasicKills"), WinRate(2, 2))
    // All 3 puzzles belong to basicKills -> counted once per puzzle (3, 2 wins)
    assertEquals(aliceRes.stats.sections("basicKills"), WinRate(3, 2))

    // Split ratings: 2 mate rounds (p1 win, p3 loss), 1 tactic round (p2 win)
    assertEquals(aliceRes.stats.matePerf.map(_.nb), Some(2))
    assertEquals(aliceRes.stats.tacticPerf.map(_.nb), Some(1))
    assert(aliceRes.stats.tacticPerf.get.glicko.rating > 1500d)
    assertEquals(
      aliceRes.mateDays.map(_._1),
      List(HistoryDays.between(createdAt, day1), HistoryDays.between(createdAt, day3))
    )
    assertEquals(aliceRes.tacticDays.map(_._1), List(HistoryDays.between(createdAt, day2)))

    // BSON round-trip preserves stored win rates and objective perfs
    val doc = PuzzleStatsApi.writeStats(alice, aliceRes.stats)
    val decoded = PuzzleStatsApi.readStats(doc)
    assertEquals(decoded.mix, aliceRes.stats.mix)
    assertEquals(decoded.themes, aliceRes.stats.themes)
    assertEquals(decoded.categories, aliceRes.stats.categories)
    assertEquals(decoded.sections, aliceRes.stats.sections)
    assertEquals(PuzzleStatsApi.readStoredPerfRaw(doc, PuzzleObjective.Mate), aliceRes.stats.matePerf)
    assertEquals(PuzzleStatsApi.readStoredPerfRaw(doc, PuzzleObjective.Tactic), aliceRes.stats.tacticPerf)

    val casualRes = summary.users.find(_.userId == casualUser).get
    assertEquals(casualRes.stats.mix, WinRate(1, 1))
    assertEquals(casualRes.stats.matePerf, None)
    assertEquals(casualRes.stats.tacticPerf, None)
    assertEquals(casualRes.mateDays, Nil)
    assertEquals(casualRes.tacticDays, Nil)

  test("PuzzleStatsApi round-trips perf.recent after more than 10 rated solves"):
    val createdAt = Instant.parse("2026-01-01T00:00:00Z")
    val user = UserId("veteran")
    val puzzles = (1 to 13)
      .map: i =>
        val id = PuzzleId(f"m$i%02d")
        id -> PuzzleStatsMigration.PuzzleSnapshot(
          id = id,
          objective = PuzzleObjective.Mate,
          themes = Set(PuzzleTheme.doubleChariotsMate.key),
          glicko = Glicko(1500d + i * 10, 60d, 0.06d),
          plays = 50
        )
      .toMap
    val rounds = (1 to 13).map: i =>
      PuzzleStatsMigration.RoundSnapshot(
        userId = user,
        puzzleId = PuzzleId(f"m$i%02d"),
        firstWin = i % 3 != 0,
        date = createdAt.plusSeconds(i * 3600L),
        angle = PuzzleAngle.mix
      )
    val summary = PuzzleStatsMigration.replay(
      puzzles = puzzles,
      userCreatedAt = Map(user -> createdAt),
      ratedUsers = Set(user),
      rounds = rounds
    )
    val res = summary.users.head
    val matePerf = res.stats.matePerf.get
    assertEquals(matePerf.nb, 13)
    assertEquals(matePerf.recent.size, 3)

    val doc = PuzzleStatsApi.writeStats(user, res.stats)
    assertEquals(PuzzleStatsApi.readStoredPerfRaw(doc, PuzzleObjective.Mate), Some(matePerf))
    assertEquals(PuzzleStatsApi.readStats(doc).matePerf.map(_.recent), Some(matePerf.recent))

  test("PuzzleHistory.withFallbacks fills empty objective series without clobbering existing history"):
    val t = Instant.parse("2026-05-01T12:00:00Z")
    val matePerf = Perf(Glicko(1620d, 80d, 0.06d), 3, Nil, Some(t))
    val tacticPerf = Perf(Glicko(1540d, 80d, 0.06d), 2, Nil, Some(t))
    val h =
      PuzzleHistory(overall = List("2026-05-01" -> 1580), mate = List("2026-04-30" -> 1600), tactic = Nil)
        .withFallbacks(Some(matePerf), Some(tacticPerf))
    assertEquals(h.overall, List("2026-05-01" -> 1580))
    assertEquals(h.mate, List("2026-04-30" -> 1600))
    assertEquals(h.tactic, List("2026-05-01" -> 1540))

  test("JsonView.angles preserves legacy themes map and adds structured sections"):
    given Translate = translatorStub.toDefault
    val all = PuzzleAngle.All(
      List(
        PuzzleTheme.Section(
          I18nKey.puzzle.recommended,
          List(
            PuzzleTheme
              .Category(I18nKey.puzzle.recommended, List(PuzzleTheme.WithCount(PuzzleTheme.mix, 100)))
          )
        ),
        PuzzleTheme.Section(
          I18nKey.puzzleTheme.basicKills,
          List(
            PuzzleTheme.Category(
              I18nKey.puzzleTheme.chariotKillingMethods,
              List(PuzzleTheme.WithCount(PuzzleTheme.doubleChariotsMate, 42))
            )
          )
        )
      )
    )
    val json = JsonView.angles(all)
    assert((json \ "themes").asOpt[play.api.libs.json.JsObject].isDefined)
    val sections = (json \ "sections").as[List[play.api.libs.json.JsObject]]
    assertEquals(sections.map(s => (s \ "key").as[String]), List("recommended", "basicKills"))
    val cats = (sections(1) \ "categories").as[List[play.api.libs.json.JsObject]]
    assertEquals(cats.map(c => (c \ "key").as[String]), List("chariotKillingMethods"))
    val themes = (cats.head \ "themes").as[List[play.api.libs.json.JsObject]]
    assertEquals((themes.head \ "key").as[String], "doubleChariotsMate")
    assertEquals((themes.head \ "count").as[Int], 42)
