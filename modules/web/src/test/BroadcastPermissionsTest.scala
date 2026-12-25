package lila.web

import play.api.mvc.Results.Ok

final class BroadcastPermissionsTest extends munit.FunSuite:
  private val headers = new ResponseHeaders {}

  test("only video responses delegate fullscreen to the embedded broadcast providers"):
    def policy(result: play.api.mvc.Result) =
      headers.withDefaultPermissionsPolicy(result).header.headers("Permissions-Policy").split(", ").toSet

    val standard = policy(Ok("ordinary page"))
    val broadcast = policy(Ok("video").withHeaders(headers.broadcastPermissionsPolicyHeader))
    assert(standard.contains("fullscreen=(self)"))
    assertEquals(
      broadcast,
      standard - "fullscreen=(self)" + """fullscreen=(self "https://www.youtube-nocookie.com" "https://player.twitch.tv")"""
    )
