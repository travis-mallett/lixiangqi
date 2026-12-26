package lila.socket

import lila.core.socket.Sri
import lila.core.socket.protocol.{ In, RawMsg }
import play.api.libs.json.Json

class SriProtocolTest extends munit.FunSuite:
  private def read(path: String, args: String) =
    RemoteSocket.Protocol.In.baseReader(new RawMsg(path, args))

  private val web = "web_12-xy9Ab"
  private val mobile = "0123456789ABCDEF"
  private val payload = """{"t":"join","d":"hook0001"}"""

  test("HTTP requests carry a single unambiguous socket ID"):
    assertEquals(Sri.parseQuery(List(mobile)), Some(Sri(mobile)))
    for values <- List(Nil, List(""), List(web, web), List(web, mobile), List(s"$web,$mobile")) do
      assertEquals(Sri.parseQuery(values), None)

  test("socket IDs accept browser and native formats and preserve Han usernames"):
    for id <- List("12345678", web, mobile, "a" * 18, "0" * 24) do assertEquals(Sri.parse(id), Some(Sri(id)))
    val args = s"$web,$mobile 棋手一"
    assertEquals(
      read("connect/sris", args),
      Some(In.ConnectSris(List(Sri(web) -> None, Sri(mobile) -> Some(UserId("棋手一")))))
    )
    assertEquals(
      read("disconnect/sris", s"$web,$mobile"),
      Some(In.DisconnectSris(List(Sri(web), Sri(mobile))))
    )
    assertEquals(
      read("tell/sri", s"$mobile 棋手一 $payload"),
      Some(
        In.TellSri(
          Sri(mobile),
          Some(UserId("棋手一")),
          "join",
          Json.parse(payload).as[play.api.libs.json.JsObject]
        )
      )
    )
    assertEquals(
      read("tell/sri", s"$web - $payload").collect { case in: In.TellSri => in.userId },
      Some(None)
    )
    assertEquals(read("connect/sris", "-"), Some(In.ConnectSris(Nil)))
    assertEquals(read("disconnect/sris", "-"), Some(In.DisconnectSris(Nil)))

  test("reject the whole update when any socket ID is malformed"):
    val invalid = List("", "short77", "a" * 25, "a" * 1000, "abc棋12345", "bad/sri1234") ++
      List(' ', ',', ':', '\t', '\r', '\n', '\u0000').map(c => s"bad${c}sri1234")
    invalid.foreach: id =>
      assertEquals(Sri.parse(id), None)
      assertEquals(read("connect/sris", s"$web,$id"), None)
      assertEquals(read("disconnect/sris", s"$id,$mobile"), None)
      assertEquals(read("tell/sri", s"$id - $payload"), None)

  test("empty fields, extra fields and malformed JSON never become lobby commands"):
    for args <- List(
        "",
        s",$web",
        s"$web,",
        s"$web,,$mobile",
        s"$web ",
        s"$web  alice",
        s"$web alice extra",
        s"$web alice\t"
      )
    do
      assertEquals(read("connect/sris", args), None)
      assertEquals(read("disconnect/sris", args), None)
    for args <- List(s"$web user,b $payload", s"$web  $payload", s"$web - [", s"$web - {}", s"$web - []") do
      assertEquals(read("tell/sri", args), None)
