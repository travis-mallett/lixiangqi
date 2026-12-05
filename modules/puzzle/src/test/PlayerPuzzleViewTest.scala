package lila.puzzle

import play.api.i18n.Lang
import play.api.libs.typedmap.TypedMap
import play.api.mvc.Headers
import play.api.mvc.request.{ RemoteConnection, RequestFactory, RequestTarget }
import lila.core.i18n.*
import lila.core.user.*
import lila.ui.{ Context, Helpers }

class PlayerPuzzleViewTest extends munit.FunSuite:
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

  // Only pure rendering is exercised. Unexpected service access fails immediately.
  private val helpers = new Helpers:
    val translator = translatorStub
    val ratingApi: lila.ui.RatingApi = null
    val langList: LangList = null
    val namer: lila.core.game.Namer = null
    def netBaseUrl = lila.core.config.BaseUrl("https://lixiangqi.org")
    def routeUrl = call => lila.core.data.Url(s"${netBaseUrl.value}${call.url}")
    def assetBaseUrl = throw new AssertionError("assetBaseUrl")
    def assetUrl(path: String) = lila.core.data.Url(s"/assets/$path")
    def safeJsonValue(value: play.api.libs.json.JsValue) = lila.core.data.SafeJsonStr(value.toString)
    def imageGetOrigin = throw new AssertionError("imageGetOrigin")
    def flairApi = throw new AssertionError("flairApi")
    def isOnline = throw new AssertionError("isOnline")
    def lightUserSync = throw new AssertionError("lightUserSync")
    def lightTeamSync = throw new AssertionError("lightTeamSync")
    def syncBelongsTo = throw new AssertionError("syncBelongsTo")
    def isProd = false
    def richText(text: String, nl2br: Boolean, expandImg: Boolean)(using lila.core.config.NetDomain) =
      throw new AssertionError("richText")

  private def player(name: String) = User(
    id = UserId(name.toLowerCase),
    username = UserName(name),
    count = lila.core.user.Count(0, 0, 0, 0, 0),
    enabled = UserEnabled(true),
    roles = Nil,
    playTime = None,
    createdAt = java.time.Instant.EPOCH,
    seenAt = None,
    kid = KidMode(false),
    lang = None,
    plan = Plan(0, false, false, None),
    hasEmail = false
  )
  private val viewer = player("Viewer")
  private val selected = player("OtherPlayer")
  private val themesRequest = RequestFactory.plain.createRequestHeader(
    RemoteConnection("127.0.0.1", false, None),
    "GET",
    RequestTarget("/training/themes", "/training/themes", Map.empty),
    "HTTP/1.1",
    Headers(),
    TypedMap.empty
  )
  private given Context = new Context:
    val req = themesRequest
    val lang = defaultLang
    def me = Some(Me(viewer))
    def user = Some(viewer)
    def userId = Some(viewer.id)
    def isAuth = true
    def isOAuth = false
    def translate = translatorStub.toDefault
    def pref = throw new AssertionError("pref")
    def ip = throw new AssertionError("ip")
    def blind = false
    def isBot = false
    def kid = KidMode(false)
    override def flash(name: String) = None

  private val anonCtx: Context = new Context:
    val req = themesRequest
    val lang = defaultLang
    def me = None
    def user = None
    def userId = None
    def isAuth = false
    def isOAuth = false
    def translate = translatorStub.toDefault
    def pref = throw new AssertionError("pref")
    def ip = throw new AssertionError("ip")
    def blind = false
    def isBot = false
    def kid = KidMode(false)
    override def flash(name: String) = None

  private val bits = new ui.PuzzleBits(helpers)
  private val view = new ui.PuzzleUi(helpers, bits)

  test("player search sidebar stays personal when another player is selected"):
    val html = view.ofPlayer(selected.username.value, Some(selected), None).body.get.render
    val sidebar = html.take(html.indexOf("page-menu__content"))
    assert(sidebar.contains("/training/history"))
    assert(sidebar.contains("/training/dashboard"))
    assert(!sidebar.contains("?u="))
    assert(!sidebar.contains("OtherPlayer"))

  test("authorized selected-player sidebar context is preserved elsewhere"):
    val html = bits.pageMenu("history", Some(selected)).render
    assert(html.contains("u=OtherPlayer"))

  test("unresolved explicit search renders status and retains editable input"):
    val query = "qa-no-such-player-91736"
    val page = view.ofPlayer(query, None, None)
    val html = page.body.get.render
    assertEquals(page.title, "puzzle:lookupOfPlayer")
    assert(html.contains(s"value=\"$query\""))
    assert(html.contains("role=\"status\""))
    assert(html.contains(s"usernameNotFound $query"))
    assert(!html.contains("fromMyGamesNone"))

  private val sampleAngles = PuzzleAngle.All(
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
            List(
              PuzzleTheme.WithCount(PuzzleTheme.doubleChariotsMate, 42),
              PuzzleTheme.WithCount(PuzzleTheme.throatCuttingMate, 15)
            )
          )
        )
      )
    )
  )

  test("puzzle themes shows the page title and 0% win rates for logged-in unattempted categories"):
    val partialStats = UserPuzzleStats(
      themes = Map(PuzzleTheme.doubleChariotsMate.key.value -> WinRate(4, 3))
    )
    val html = view.themes(sampleAngles, history = None, stats = Some(partialStats)).body.get.render
    assert(html.contains(s"<h1 class=\"box__top\">${I18nKey.site.xiangqiPuzzlesTitle.value}</h1>"))
    assert(html.contains("75%"))
    assert(html.contains("(3/4)"))
    // 1 section + 1 nested category + 2 unattempted cards (mix, throatCuttingMate) = 4 zero-percent badges
    assertEquals(
      html.sliding("title=\"winRate: 0% (0/0)\"".length).count(_ == "title=\"winRate: 0% (0/0)\""),
      4
    )
    assertEquals(html.sliding("puzzle-themes__ring".length).count(_ == "puzzle-themes__ring"), 5)

  test("puzzle themes hides win-rate badges and rings for logged-out visitors"):
    val html = view.themes(sampleAngles, history = None, stats = None)(using anonCtx).body.get.render
    assert(html.contains(s"<h1 class=\"box__top\">${I18nKey.site.xiangqiPuzzlesTitle.value}</h1>"))
    assert(!html.contains("puzzle-themes__winrate"))
    assert(!html.contains("puzzle-themes__ring"))

  test("puzzle themes prominently displays overall puzzle rating in the history card only when rated"):
    val history = lila.core.history.PuzzleHistory(
      overall = List("2026-01-01" -> 1642),
      mate = List("2026-01-01" -> 1700),
      tactic = List("2026-01-01" -> 1580)
    )
    val ratedHtml =
      view
        .themes(
          sampleAngles,
          history = Some(history),
          stats = None,
          puzzleRating = Some(chess.IntRating(1642))
        )
        .body
        .get
        .render
    assert(ratedHtml.contains("correspondence-history__rating"))
    assert(ratedHtml.contains("correspondence-history__rating-value\">1642</strong>"))

    val unratedHtml =
      view
        .themes(
          sampleAngles,
          history = Some(lila.core.history.PuzzleHistory.empty),
          stats = None,
          puzzleRating = None
        )
        .body
        .get
        .render
    assert(!unratedHtml.contains("correspondence-history__rating"))
