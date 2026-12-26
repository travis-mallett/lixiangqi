package lila.relay

class HttpStatusTest extends munit.FunSuite:
  private val source =
    lila.common.url.parse("https://feeds.example.org/private/round.pgn?key=fixture").toOption.get

  test("relay status errors contain only the response code and host"):
    val error = HttpClient.Status(403, source.host)
    assertEquals(error.getMessage, "403: feeds.example.org")
    assertEquals(SyncLog.event(0, Some(error)).error, Some("403: feeds.example.org"))

  test("a bad request remains identifiable for the conditional request retry"):
    val error: Exception = HttpClient.Status(400, source.host)
    error match
      case HttpClient.Status(400, host) => assertEquals(host.toString, "feeds.example.org")
      case _ => fail("missing status code")
