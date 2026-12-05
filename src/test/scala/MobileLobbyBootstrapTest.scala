package controllers

import play.api.mvc.Headers

class MobileLobbyBootstrapTest extends munit.FunSuite:
  test("a client that supplies its own socket bearer receives no token in the response"):
    assertEquals(
      MobilePlay.legacySocketToken(Headers("X-Mobile-Socket-Auth" -> "bearer"), true)(Some("fixture")),
      None
    )

  test("old account clients retain their bootstrap field and guests never receive a socket token"):
    for headers <- List(Headers(), Headers("X-Mobile-Socket-Auth" -> "unknown")) do
      assertEquals(MobilePlay.legacySocketToken(headers, true)(Some("fixture")), Some("fixture"))
      assertEquals(MobilePlay.legacySocketToken(headers, false)(Some("fixture")), None)
