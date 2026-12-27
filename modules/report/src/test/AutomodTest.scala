package lila.report

import play.api.libs.json.Json

class AutomodTest extends munit.FunSuite:
  private val result = Json.obj("quality" -> "weak", "reason" -> "example }", "detail" -> Json.obj("n" -> 1))
  private val json = Json.stringify(result)
  private val trace = """<think>{"quality":"great"}</think>"""

  test("only a complete final object supplies the assessment"):
    List(
      json,
      s"  $trace\n$json ",
      s"$trace $trace ```json\n$json\n```",
      s"```\r\n$json\r\n```"
    ).foreach: input =>
      assertEquals(Automod.extractJsonFromResponse(input), Right(result))

  test("incomplete or ambiguous model output cannot supply an assessment"):
    List(
      s"<think>$json",
      s"$trace<think>$json",
      s"<think>$trace$json",
      s"</think>$json",
      trace,
      s"prose $json",
      s"$json outside",
      s"$json $json",
      s"```json\n$json",
      "[]",
      "{",
      ""
    ).foreach: input =>
      assert(Automod.extractJsonFromResponse(input).isLeft, input)
