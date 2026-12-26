package lila.study

import lila.core.study.Visibility
import lila.core.user.{ Count, KidMode, Plan, UserEnabled }
import lila.core.userId.UserName

final class StudyVisibilityTest extends munit.FunSuite:
  private val user = User(
    id = UserId("studyauthor"),
    username = UserName("StudyAuthor"),
    count = Count(0, 0, 0, 0, 0),
    enabled = UserEnabled.Yes,
    roles = Nil,
    playTime = None,
    createdAt = nowInstant,
    seenAt = None,
    kid = KidMode.No,
    lang = None,
    plan = Plan(0, active = false, lifetime = false, since = None),
    hasEmail = false
  )

  test("study creation respects each visibility value before persistence"):
    Visibility.values.foreach: visibility =>
      val data = StudyForm.form
        .bind(
          Map(
            "name" -> "Cannon endings",
            "visibility" -> visibility.key,
            "computer" -> "everyone",
            "explorer" -> "owner",
            "cloneable" -> "nobody",
            "shareable" -> "member",
            "chat" -> "contributor"
          )
        )
        .get
      val study = data.newStudy(user)
      assertEquals(study.visibility, visibility)
      assert(study.canView(Some(user.id)))
      assertEquals(study.canView(None), visibility != Visibility.`private`)
      assertEquals(study.canView(Some(UserId("reader"))), visibility != Visibility.`private`)

  test("unconfigured imports remain unlisted"):
    assert(Study.make(user, Study.From.Scratch).isUnlisted)

  test("an empty cleaned study name leaves the default intact"):
    val data = StudyForm.form
      .bind(
        Map(
          "name" -> "\u200b",
          "visibility" -> "public",
          "computer" -> "everyone",
          "explorer" -> "owner",
          "cloneable" -> "nobody",
          "shareable" -> "member",
          "chat" -> "contributor"
        )
      )
      .get
    assertEquals(data.studyName, None)
    assertEquals(data.newStudy(user).name, Study.make(user, Study.From.Scratch).name)
    val named = data.copy(name = "  炮兵对士象  ").newStudy(user)
    assertEquals(named.name.value, "炮兵对士象")
