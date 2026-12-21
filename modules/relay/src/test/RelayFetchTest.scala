package lila.relay

import chess.format.pgn.PgnStr
import chess.TournamentClock
import chess.Clock.*
import play.api.Mode
import lila.relay.RelayRoundForm.cleanUrl

class RelayFetchTest extends munit.FunSuite:

  import RelayFetch.injectTimeControl.*

  val p1 = PgnStr("""
[Event "SixDays Budapest June GMA"]
[BlackPlayerId "fixture:1141058"]

1. a4a5 { [%eval 0.16] [%clk 1:27:11] }
1... i7i6 { [%eval 0.5] [%clk 1:30:31] }
""")

  val p2 = PgnStr("""
[Event "SixDays Budapest June GMA"]
[TimeControl "5+3"]
[BlackPlayerId "fixture:1141058"]

1. a4a5 { [%eval 0.16] [%clk 1:27:11] }
1... i7i6 { [%eval 0.5] [%clk 1:30:31] }""")

  val tc = TournamentClock(LimitSeconds(15 * 60), IncrementSeconds(10))

  test("inject time control"):
    assertEquals(
      in(tc)(p1),
      PgnStr(s"""[TimeControl "15+10"]\n${p1}""")
    )
    assertEquals(in(tc)(p2), p2)

  given Mode = Mode.Prod
  def parseUrl(str: String) = lila.common.url.parse(str).toOption

  test("clean source urls"):
    assertEquals(
      cleanUrl("https://example.com/games.pgn"),
      parseUrl("https://example.com/games.pgn")
    )
    assertEquals(
      cleanUrl("http://example.com/games.pgn"),
      parseUrl("http://example.com/games.pgn")
    )

  test("clean source urls: reject non-https/http schemas"):
    assertEquals(
      cleanUrl("ftp://example.com/games.pgn"),
      None
    )

  test("clean source urls: abide blacklist"):
    assertEquals(
      cleanUrl("https://google.com/games.pgn"),
      None
    )

  test("clean source urls: allow chess.com"):
    assertEquals(
      cleanUrl("https://www.chess.com/events/v1/api/1234.pgn"),
      parseUrl("https://www.chess.com/events/v1/api/1234.pgn")
    )
    assertEquals(
      cleanUrl("https://api.chess.com/pub/1234.pgn"),
      parseUrl("https://api.chess.com/pub/1234.pgn")
    )
    assertEquals(
      cleanUrl("https://chess.com/events/v1/api/1234.pgn"),
      None
    )

  test("broadcast fetches only resolve public IPv4 and IPv6 destinations"):
    List(
      "127.0.0.1",
      "10.0.0.1",
      "169.254.1.1",
      "100.64.0.1",
      "192.168.1.1",
      "224.0.0.1",
      "::1",
      "fc00::1",
      "fe80::1",
      "2001:db8::1"
    ).foreach: host =>
      intercept[java.net.UnknownHostException](HttpClient.resolvePublic(host))
    List("1.1.1.1", "2606:4700:4700::1111").foreach: host =>
      assertEquals(HttpClient.resolvePublic(host), java.net.InetAddress.getByName(host))
