package controllers

class MobilePlayerChatTest extends munit.FunSuite:
  test("player messages cannot be redirected to the spectator room"):
    for text <- List("/w hello", " /W hello", "/whisper hello", "  ", "a" * 141) do
      assertEquals(MobilePlay.playerMessage(Map("text" -> Seq(text))), None)
    assertEquals(MobilePlay.playerMessage(Map("text" -> Seq("hello", "/w hello"))), None)
    assertEquals(MobilePlay.playerMessage(Map.empty), None)

  test("only the message text is taken from the request"):
    val fields = Map("text" -> Seq("  你好  "), "room" -> Seq("spectator"), "user" -> Seq("someone"))
    assertEquals(MobilePlay.playerMessage(fields), Some("你好"))
    assertEquals(MobilePlay.playerMessage(Map("text" -> Seq("a" * 140))), Some("a" * 140))
