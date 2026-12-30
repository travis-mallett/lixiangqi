package lila.pref

import munit.FunSuite
import play.api.i18n.Lang

import lila.xiangqi.Xiangqi.NotationStyle

class PrefTest extends FunSuite:

  private def lang(code: String) = Lang.get(code).get

  test("board JSON preserves independent false preferences with standard and speed-adjusted animation"):
    for
      highlight <- List(true, false)
      destination <- List(true, false)
    do
      val pref = Pref.default.copy(highlight = highlight, destination = destination)
      for json <- List(boardPreferences(pref), boardPreferences(pref, 42.5)) do
        assertEquals((json \ "highlight").as[Boolean], highlight)
        assertEquals((json \ "destination").as[Boolean], destination)
        assertEquals((json \ "moveEvent").as[Int], pref.moveEvent)
      assertEquals((boardPreferences(pref) \ "animationDuration").as[Int], pref.animationMillis)
      assertEquals((boardPreferences(pref, 42.5) \ "animationDuration").as[Double], 42.5)

  test("automatic Xiangqi notation follows the site language"):
    val pref = Pref.default.copy(pieceNotation = Pref.PieceNotation.AUTO)
    assertEquals(pref.xiangqiNotationStyle(lang("zh-CN")), NotationStyle.Chinese)
    assertEquals(pref.xiangqiNotationStyle(lang("zh-TW")), NotationStyle.Chinese)
    assertEquals(pref.xiangqiNotationStyle(lang("es-ES")), NotationStyle.English)

  test("explicit Xiangqi notation overrides the site language"):
    val english = Pref.default.copy(pieceNotation = Pref.PieceNotation.ENGLISH)
    val chinese = Pref.default.copy(pieceNotation = Pref.PieceNotation.CHINESE)
    assertEquals(english.xiangqiNotationStyle(lang("zh-CN")), NotationStyle.English)
    assertEquals(chinese.xiangqiNotationStyle(lang("es-ES")), NotationStyle.Chinese)

  test("board animation preferences distinguish on, off, and custom selections"):
    import Pref.BoardAnimation.*

    assert(valid(0))
    assert(valid(ALL))
    assert(valid(custom(CHECK | CHECKMATE)))
    assertEquals(mask(custom(CHECK | CHECKMATE)), CHECK | CHECKMATE)
    assert(isCustom(custom(0)))
    assert(isCustom(custom(ALL)))
    assert(!valid(CAPTURE | CHECK))
    assert(!valid(64))

  test("default appearance independently identifies every selected component"):
    val appearance = Pref.default.appearance
    assertEquals(appearance, Appearance.default)
    assertEquals(appearance.uiTheme, UiThemes.dark.key)
    assertEquals(appearance.background, Backgrounds.none.key)
    assertEquals(appearance.boardTheme, BoardThemes.lixiangqiDefault.key)
    assertEquals(appearance.pieceSet, PieceSets.default.key)
    assertEquals(PieceSets.default, PieceSets.defaultWood)
    assertEquals(appearance.soundSet, SoundSets.standard.key)
    assertEquals(appearance.musicSet, MusicSets.gentleAncient.key)
    assert(appearance.board.isDefault)

  test("appearance catalogs use unique stable keys"):
    List(
      UiThemes.all.map(_.key),
      Backgrounds.all.map(_.key),
      BoardThemes.all.map(_.key),
      PieceSets.all.map(_.key),
      SoundSets.all.map(_.key),
      MusicSets.all.map(_.key)
    ).foreach: keys =>
      assertEquals(keys.distinct, keys)

  test("background catalog follows the appearance picker order"):
    assertEquals(
      Backgrounds.all.map(_.key),
      List(
        Backgrounds.none.key,
        Backgrounds.wudang.key,
        Backgrounds.peachBlossom.key,
        Backgrounds.pangu.key,
        Backgrounds.pagoda.key,
        Backgrounds.wood.key,
        Backgrounds.greenScreen.key
      )
    )

  test("background music catalog contains only the licensed selectable tracks"):
    assertEquals(
      MusicSets.all.map(track => (track.key, track.name)),
      List(
        MusicSets.gentleAncient.key -> "Gentle Ancient-Style Music",
        MusicSets.wuxia3.key -> "Wuxia 3 (Healing)"
      )
    )
    assert(MusicSets.all.forall(_.attribution.nonEmpty))
    assert(!MusicSets.contains(MusicSets.none.key))
    assert(!MusicSets.contains("standard"))

  test("piece sets expose a complete unique CSS asset map"):
    PieceSets.all.foreach: pieceSet =>
      val assets = PieceSets.assets(pieceSet.key)
      assertEquals(assets.size, 41)
      assertEquals(assets.count(_._2.endsWith("-banner")), 2)
      assertEquals(assets.map(_._2).distinct, assets.map(_._2))
      assert(assets.forall((path, variable) => path.endsWith(".svg") && variable.startsWith("--")))
      for back <- List("red", "black", "neutral") do
        assert(assets.exists(_._2 == s"--board-piece-back-$back"))

  test("piece sets are assigned to the board-piece menu categories"):
    import PieceSetCategory.*

    assertEquals(
      PieceSets.all.map(pieceSet => pieceSet.key -> pieceSet.category),
      List(
        PieceSets.defaultWood.key -> Traditional,
        PieceSets.wudang.key -> Traditional,
        PieceSets.paperTraditional.key -> Traditional,
        PieceSets.international.key -> GraphicalSymbols,
        PieceSets.western.key -> Other,
        "xiangqi-white" -> Traditional,
        "xiangqi-white-international" -> GraphicalSymbols,
        "celestial-lacquer" -> Traditional,
        "qing-jade" -> Traditional
      )
    )

  test("appearance component changes leave other selections unchanged"):
    val boardChange =
      PrefSingleChange.changes("boardTheme").asInstanceOf[PrefSingleChange.Change[String]]
    val changed = boardChange.update(BoardThemes.tournament.key)(Pref.default).appearance
    assertEquals(changed.uiTheme, Appearance.default.uiTheme)
    assertEquals(changed.background, Appearance.default.background)
    assertEquals(changed.boardTheme, BoardThemes.tournament.key)
    assertEquals(changed.pieceSet, Appearance.default.pieceSet)

  test("Cracked Stone selects Celestial Lacquer unless matching pieces are disabled"):
    val select = PrefSingleChange.changes("boardTheme").asInstanceOf[PrefSingleChange.Change[String]]
    val changed = select.update("xiangqi-cracked-stone")(Pref.default).appearance
    assertEquals(changed.boardTheme, "xiangqi-cracked-stone")
    assertEquals(changed.pieceSet, "celestial-lacquer")
    val manual = Appearance.default.copy(selectMatchingPieces = false)
    assertEquals(manual.selectBoard("xiangqi-cracked-stone").pieceSet, manual.pieceSet)
    assertEquals(Appearance.default.boardTheme, "lixiangqi-default")
    assertEquals(Appearance.default.pieceSet, "default-wood")

  test("sessions persist every appearance component independently"):
    val appearance = Appearance.default.copy(
      uiTheme = UiThemes.light.key,
      background = Backgrounds.customKey,
      backgroundUrl = "https://example.test/background.jpg".some,
      boardTheme = BoardThemes.tournament.key,
      musicSet = MusicSets.wuxia3.key,
      board =
        Appearance.BoardSettings(brightness = 80, contrast = 120, saturation = 60, opacity = 70, hue = 15)
    )
    assertEquals(appearance.sessionValues.keySet, Appearance.sessionKeys)
    assertEquals(appearance.sessionValues("uiTheme"), UiThemes.light.key)
    assertEquals(appearance.sessionValues("backgroundUrl"), "https://example.test/background.jpg")
    assertEquals(appearance.sessionValues("boardBrightness"), "80")
    assertEquals(appearance.sessionValues("boardSaturation"), "60")

  test("background selection resolves registered and custom images"):
    assertEquals(Appearance.default.backgroundImage, None)
    assertEquals(Backgrounds.greenScreen.image, "/assets/images/background/green-screen.svg".some)
    assertEquals(
      Appearance.default.copy(background = Backgrounds.pangu.key).backgroundImage,
      Backgrounds.pangu.image
    )
    val customUrl = "https://example.test/background.jpg"
    assertEquals(
      Appearance.default
        .copy(background = Backgrounds.customKey, backgroundUrl = customUrl.some)
        .backgroundImage,
      customUrl.some
    )
