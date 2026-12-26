package lila.user

import lila.core.user.{ Count, KidMode, Plan, User, UserEnabled, UserMark, UserMarks }
import lila.core.socket.IsOnline

class ProfileJsonTest extends munit.FunSuite:
  private val view = JsonView(IsOnline(_ => false))
  private val user = User(
    id = UserId("testplayer"),
    username = UserName("TestPlayer"),
    count = Count(0, 0, 0, 0, 0),
    enabled = UserEnabled.Yes,
    roles = Nil,
    playTime = None,
    createdAt = java.time.Instant.EPOCH,
    seenAt = None,
    kid = KidMode.No,
    lang = None,
    plan = Plan(0, active = false, lifetime = false, since = None),
    hasEmail = false
  )

  test("only the owner sees their profile and round data without the violation marker"):
    val marked = user.copy(marks = UserMarks(List(UserMark.engine)))
    def both(viewer: Option[UserId]) = List(
      view.full(marked, None, withProfile = true, viewer = viewer),
      view.roundPlayer(marked, None, viewer)
    )
    both(Some(user.id)).foreach(js => assert(!(js \ "tosViolation").asOpt[Boolean].contains(true)))
    List(None, Some(UserId("other"))).foreach: viewer =>
      both(viewer).foreach(js => assert((js \ "tosViolation").as[Boolean]))

  test("owners can read their own moderated profile without changing public visibility"):
    val profile = lila.core.user.Profile(realName = Some("Player"), bio = Some("My story"))
    val marked = user.copy(marks = UserMarks(List(UserMark.troll)), profile = Some(profile))
    def read(viewer: Option[UserId], show: Boolean = true) =
      view.full(marked, None, withProfile = show, viewer = viewer) \ "profile"
    assertEquals((read(Some(user.id)) \ "bio").asOpt[String], profile.bio)
    assertEquals((read(Some(user.id)) \ "realName").asOpt[String], profile.realName)
    assert(read(Some(user.id), false).toOption.isEmpty)
    List(None, Some(UserId("other"))).foreach: viewer =>
      assert((read(viewer) \ "bio").toOption.isEmpty)
      assert((read(viewer) \ "realName").toOption.isEmpty)
