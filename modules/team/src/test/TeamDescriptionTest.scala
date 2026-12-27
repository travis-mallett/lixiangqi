package lila.team

final class TeamDescriptionTest extends munit.FunSuite:
  private val spam = new lila.core.security.SpamApi:
    def detect(text: String) = false
    def replace(text: String) = text.replace("?ref=affiliate", "").replace("chess-bot", "[redacted]")

  private val plain = "Welcome to our team. Read the [guide](https://example.org/guide)"
  private val submitted = plain.dropRight(1) + "?ref=affiliate)"

  test("team descriptions are filtered on input without rewriting the form when filled"):
    val (_, publicField) = TeamForm.Fields.description(spam)
    val (_, privateField) = TeamForm.Fields.descPrivate(spam)
    assertEquals(publicField.bind(Map("" -> submitted)), Right(Markdown(plain)))
    assertEquals(privateField.bind(Map("" -> submitted)), Right(Some(Markdown(plain))))
    assertEquals(privateField.bind(Map.empty), Right(None))
    assertEquals(publicField.unbind(Markdown(submitted)), Map("" -> submitted))
    assert(publicField.bind(Map("" -> "too short")).isLeft)
    assert(privateField.bind(Map("" -> ("x" * 4001))).isLeft)

  test("description limits apply both before and after replacement"):
    val (_, publicField) = TeamForm.Fields.description(spam)
    val (_, privateField) = TeamForm.Fields.descPrivate(spam)
    assert(publicField.bind(Map("" -> "https://example.org/?ref=affiliate")).isLeft)
    val expands = "x" * 3990 + " chess-bot"
    val shrinks = "x" * 4000 + "?ref=affiliate"
    for text <- List(expands, shrinks) do
      assert(publicField.bind(Map("" -> text)).isLeft)
      assert(privateField.bind(Map("" -> text)).isLeft)
    val atLimit = "x" * 3989 + " chess-bot"
    assertEquals(privateField.bind(Map("" -> atLimit)), Right(Some(Markdown("x" * 3989 + " [redacted]"))))

  test("single-setting API updates use the same description policy"):
    val changes = TeamSingleChange.changes(spam)
    for key <- List("description", "descPrivate") do
      val form = changes(key).form
      val value = form.bind(Map(key -> submitted)).get
      assertEquals(form.fill(value).data(key), plain)
