package lila.web

class ImagePreviewLimitTest extends munit.FunSuite:
  private given Executor = scala.concurrent.ExecutionContext.parasitic
  private given lila.core.config.RateLimit = lila.core.config.RateLimit.Yes

  test("authorizing image previews has a separate per-editor allowance"):
    val limits = new Limiters
    val editor = UserId("editor")
    (1 to 30).foreach: _ =>
      assert(limits.imagePreview(editor, false)(true))
    assert(!limits.imagePreview(editor, false)(fail("over-budget lookup ran")))
    assert(limits.imagePreview(UserId("other"), false)(true))
