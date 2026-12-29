package lila.pref

import play.api.libs.typedmap.TypedMap
import play.api.mvc.{ Headers, Session }
import play.api.mvc.request.{ Cell, RemoteConnection, RequestAttrKey, RequestFactory, RequestTarget }
import reactivemongo.api.bson.BSONDocumentHandler

import lila.core.pref.{ Challenge, InsightShare, Message, StudyInvite }

class PreferenceBoundaryTest extends munit.FunSuite:
  private val appearance = Appearance.default.copy(
    uiTheme = UiThemes.light.key,
    background = Backgrounds.customKey,
    backgroundUrl = Some("https://example.org/paper.jpg"),
    selectMatchingPieces = false,
    pieceSet = PieceSets.western.key,
    board = Appearance.BoardSettings(80, 110, 75, 90, 15)
  )

  private def request(query: (String, String)*) =
    RequestFactory.plain
      .createRequestHeader(
        RemoteConnection("192.0.2.1", true, None),
        "GET",
        RequestTarget("/", "/", query.map((key, value) => key -> Seq(value)).toMap),
        "HTTP/1.1",
        Headers(),
        TypedMap.empty
      )
      .addAttr(RequestAttrKey.Session, Cell(Session(appearance.sessionValues)))

  test("guest settings survive a session and explicit query overrides expire with the request"):
    val stored = Pref.default.copy(appearance = appearance)
    val preview = request(
      "background" -> Backgrounds.pangu.key,
      "uiTheme" -> "auto",
      "pieceSet" -> "",
      "boardBrightness" -> "120",
      "follow" -> "0"
    )
    val expected = appearance.copy(
      background = Backgrounds.pangu.key,
      backgroundUrl = None,
      board = appearance.board.copy(brightness = 120)
    )
    assertEquals(RequestPref.fromRequest(preview), stored.copy(appearance = expected))
    assertEquals(RequestPref.fromRequest(request()), stored)

  test("signed-in appearance overrides ignore guest settings and preserve privacy and gameplay"):
    val saved = Pref
      .create(UserId("alice"))
      .copy(
        appearance = Appearance.default.copy(board = appearance.board),
        follow = false,
        message = Message.NEVER,
        premove = false
      )
    val invalid = request(
      "pieceSet" -> "retired",
      "boardTheme" -> "unknown",
      "boardContrast" -> "99999999999999",
      "boardOpacity" -> "-1",
      "boardBrightness" -> "150",
      "boardHue" -> "invalid",
      "selectMatchingPieces" -> "invalid",
      "message" -> Message.ALWAYS.toString,
      "premove" -> "1"
    )
    val board = appearance.board.copy(brightness = 140, opacity = 0)
    assertEquals(
      RequestPref.queryParamOverride(invalid)(saved),
      saved.copy(appearance = saved.appearance.copy(board = board))
    )

  test("privacy updates survive website validation, database encoding and native settings JSON"):
    import PrefHandlers.given
    val saved = Pref.create(UserId("alice")).copy(appearance = appearance, submitMove = 17)
    val data = PrefForm.prefOf(saved).data ++ Map(
      "follow" -> "0",
      "message" -> Message.FRIEND.toString,
      "studyInvite" -> StudyInvite.NEVER.toString,
      "challenge" -> Challenge.NEVER.toString,
      "insightShare" -> InsightShare.NOBODY.toString
    )
    val form = PrefForm.pref(lichobile = false)
    val submitted = form.bind(data).get.apply(saved)
    val handler = summon[BSONDocumentHandler[Pref]]
    val loaded = handler.readDocument(handler.writeTry(submitted).get).get
    assertEquals(
      loaded,
      saved.copy(
        follow = false,
        message = Message.FRIEND,
        studyInvite = StudyInvite.NEVER,
        challenge = Challenge.NEVER,
        insightShare = InsightShare.NOBODY
      )
    )
    val json = toJson(loaded, lichobileCompat = false)
    assertEquals((json \ "follow").as[Boolean], false)
    assertEquals((json \ "message").as[Int], Message.FRIEND)
    assertEquals((json \ "studyInvite").as[Int], StudyInvite.NEVER)
    assertEquals((json \ "challenge").as[Int], Challenge.NEVER)
    assertEquals((json \ "insightShare").as[Int], InsightShare.NOBODY)
    assertEquals((json \ "submitMove").as[Int], 17)

  test("website and single-field updates both reject unknown privacy options"):
    val data = PrefForm.prefOf(Pref.default).data
    val form = PrefForm.pref(lichobile = false)
    for
      field <- List("follow", "message", "studyInvite", "challenge", "insightShare")
      value <- List("-1", "99", "unknown")
    do
      assert(form.bind(data.updated(field, value)).errors.exists(_.key == field), s"$field=$value")
      assert(PrefSingleChange.changes(field).form.bind(Map(field -> value)).hasErrors, s"$field=$value")
