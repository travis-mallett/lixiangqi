package lila.i18n

import play.api.i18n.Lang

import scala.jdk.CollectionConverters.*

import lila.core.i18n.{ I18nKey, defaultLang }

class TranslationTest extends munit.FunSuite:

  Registry.syncLoadLanguages()

  given lila.core.i18n.Translator = lila.i18n.Translator

  test("English fallback requires a loaded locale without any of the primary messages"):
    val study = I18nKey.study.allStudies
    val puzzle = I18nKey.puzzleTheme.mix
    val missing = I18nKey.site.xiangqiPuzzlesTitle
    assert(Registry.hasOnlyFallback(Lang("mg", "MG"), List(study, puzzle)))
    for lang <- List(Lang("zh", "TW"), Lang("pt", "PT"), Lang("ja", "JP")) do
      assert(Registry.hasOnlyFallback(lang, List(missing)))
      assert(!Registry.hasOnlyFallback(lang, List(missing, study)))
      assert(!Registry.hasOnlyFallback(lang, List(puzzle)))
    assert(!Registry.hasOnlyFallback(Lang("mg", "MG"), Nil))
    assert(!Registry.hasOnlyFallback(Lang("xx", "XX"), List(study)))
    assert(!Registry.hasOnlyFallback(defaultLang, List(study)))

  test("packaged forum namespace resolves labels and falls back for untranslated languages"):
    for lang <- List(defaultLang, Lang("en", "US"), Lang("ja", "JP")) do
      given Lang = lang
      assertEquals(I18nKey.forum.xiangqiDiscussion.txt(), "Xiangqi Discussion")
      assertEquals(I18nKey.forum.gameAnalysis.txt(), "Game Analysis")
      assertEquals(I18nKey.forum.feedback.txt(), "LiXiangQi Feedback")
      assertEquals(I18nKey.forum.offTopic.txt(), "Off-Topic")
      assertEquals(I18nKey.forum.sections.txt(), "Sections")
      assertEquals(I18nKey.forum.noDiscussions.txt(), "No discussions yet")

  test("packaged forum namespace resolves localized labels"):
    for (lang, discussion, empty) <- List(
        (Lang("es", "ES"), "Debate sobre xiangqi", "Todavía no hay debates"),
        (Lang("zh", "CN"), "象棋讨论", "暂无讨论")
      )
    do
      given Lang = lang
      assertEquals(I18nKey.forum.xiangqiDiscussion.txt(), discussion)
      assertEquals(I18nKey.forum.noDiscussions.txt(), empty)

  test("be valid"):
    val en = Registry.getAll(defaultLang).get
    var tested = 0
    val errors: List[String] = LangList.all.flatMap { (lang, name) =>
      Registry.getAll(lang).get.asScala.toMap.flatMap { (k, v) =>
        try
          val enTrans: String = en.get(k) match
            case literal: Simple => literal.message
            case literal: Escaped => literal.message
            case plurals: Plurals => plurals.messages.getOrElse(I18nQuantity.Other, plurals.messages.head._2)
          val args = argsForKey(enTrans)
          v match
            case literal: Simple =>
              tested = tested + 1
              literal.formatTxt(args)
            case literal: Escaped =>
              tested = tested + 1
              literal.formatTxt(args)
            case plurals: Plurals =>
              plurals.messages.keys.foreach { qty =>
                tested = tested + 1
                assert(plurals.formatTxt(qty, args).nonEmpty)
              }
          None
        catch
          case _: MatchError => None // Extra translation
          case e: Exception => Some(s"${lang.code} $name $k -> $v - ${e.getMessage}")
      }
    }.toList
    println(s"$tested translations tested")
    assertEquals(errors, Nil)
  test("escape html"):
    import scalatags.Text.all.*
    given Lang = defaultLang
    assertEquals(I18nKey.site.depthX("string"), RawFrag("Depth string"))
    assertEquals(I18nKey.site.depthX("<string>"), RawFrag("Depth &lt;string&gt;"))
    assertEquals(I18nKey.site.depthX(Html("<html>")), RawFrag("Depth &lt;html&gt;"))

  test("course, manual and server-only notification catalogs preserve English copy"):
    given Lang = defaultLang
    assertEquals(I18nKey.xiangqiLearn.xiangqiCourseTitle.txt(), "Fundamentals of Xiangqi")
    assertEquals(
      I18nKey.ancientManuals.ancientManualZichudonglaiwudishouTitle.txt(),
      "The Invincible Xiangqi Manual"
    )
    assertEquals(I18nKey.web.pushOpponentPlayed.txt("Red", "C2=5"), "Red played C2=5")

  test("website messages preserve English copy and fall back for untranslated locales"):
    for lang <- List(defaultLang, Lang("kab", "DZ"), Lang("ja", "JP"), Lang("be", "BY")) do
      given Lang = lang
      assertEquals(I18nKey.gameCatalog.catalogWeeklyAdded.pluralTxt(0), "new games added this week!")
      assertEquals(I18nKey.gameCatalog.catalogWeeklyAdded.plural(21).render, "new games added this week!")
      assertEquals(I18nKey.web.gameCatalogEventTitle.txt("Championship"), "Championship — Games Database")
      assertEquals(I18nKey.gameCatalog.catalogWeeklyAdded.pluralTxt(1), "new game added this week!")
      assertEquals(I18nKey.gameCatalog.catalogWeeklyAdded.pluralTxt(2), "new games added this week!")

  test("localized game catalog uses French plural forms"):
    given Lang = Lang("fr", "FR")
    assertEquals(
      I18nKey.gameCatalog.catalogWeeklyAdded.pluralTxt(0),
      "nouvelle partie ajoutée cette semaine !"
    )
    assertEquals(
      I18nKey.gameCatalog.catalogWeeklyAdded.pluralTxt(2),
      "nouvelles parties ajoutées cette semaine !"
    )

  test("quotes"):
    given Lang = Lang("fr", "FR")
    assertEquals(
      I18nKey.faq.explainingEnPassant.txt("link1", "link2", "link3"),
      """Il s'agit d'un mouvement légal appelé "capture en passant" ou "prise en passant". L'article de Wikipedia donne un link1.

Il est décrit dans la section 3.7 (d) des link2 :

"Un pion occupant une case de la même rangée et sur une file adjacente à celle du pion adverse qui vient d'avancer de deux cases en un seul coup depuis sa case d'origine peut capturer le pion de cet adversaire comme si ce dernier n'avait été déplacé que d'une seule case. Cette capture n'est légale que lors du mouvement qui suit cette avance et est appelée "capture en passant"".

Voir les link3 sur ce coup pour vous entraîner."""
    )
  test("user backslashes"):
    given Lang = Lang("ur", "PK")
    assertEquals(I18nKey.site.keyMoveBackwardOrForward.txt(), """چال اگلی\پچھلی""")

  test("xiangqi puzzle theme names use their localized titles"):
    def assertTitles(lang: Lang, centroid: String, horse: String) =
      given Lang = lang
      assertEquals(I18nKey.puzzleTheme.centroidPawnMate.txt(), centroid)
      assertEquals(I18nKey.puzzleTheme.octagonalHorse.txt(), horse)
    assertTitles(Lang("en", "GB"), "Centroid Pawn Attack (小鬼坐龙廷)", "Octagonal Horse (八角马)")
    assertTitles(Lang("en", "US"), "Centroid Pawn Attack (小鬼坐龙廷)", "Octagonal Horse (八角马)")
    assertTitles(Lang("zh", "CN"), "小鬼坐龙廷", "八角马")
    assertTitles(Lang("zh", "TW"), "小鬼坐龙廷", "八角马")

  test("white faced general has localized titles and English fallback"):
    for (lang, title) <- List(
        Lang("en", "GB") -> "White Faced General (白脸将)",
        Lang("en", "US") -> "White Faced General (白脸将)",
        Lang("ja", "JP") -> "White Faced General (白脸将)",
        Lang("zh", "CN") -> "白脸将",
        Lang("zh", "TW") -> "白臉將"
      )
    do
      given Lang = lang
      assertEquals(I18nKey.puzzleTheme.whiteFacedGeneral.txt(), title)

  test("double cannons has localized titles and English fallback"):
    for (lang, title) <- List(
        Lang("en", "GB") -> "Double Cannons (重炮杀)",
        Lang("en", "US") -> "Double Cannons (重炮杀)",
        Lang("ja", "JP") -> "Double Cannons (重炮杀)",
        Lang("zh", "CN") -> "重炮杀",
        Lang("zh", "TW") -> "重炮殺"
      )
    do
      given Lang = lang
      assertEquals(I18nKey.puzzleTheme.doubleCannons.txt(), title)

  private def argsForKey(k: String): List[String] =
    if k.contains("%s") then List("arg1")
    else if k.contains("%6$s") then List("arg1", "arg2", "arg3", "arg4", "arg5", "arg6")
    else if k.contains("%5$s") then List("arg1", "arg2", "arg3", "arg4", "arg5")
    else if k.contains("%4$s") then List("arg1", "arg2", "arg3", "arg4")
    else if k.contains("%3$s") then List("arg1", "arg2", "arg3")
    else if k.contains("%2$s") then List("arg1", "arg2")
    else if k.contains("%1$s") then List("arg1")
    else Nil
