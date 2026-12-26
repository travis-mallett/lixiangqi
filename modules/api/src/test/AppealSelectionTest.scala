package lila.api

import lila.appeal.{ Appeal, AppealTopicApi, UserAppeals, UserStatus }
import lila.core.misc.AppealTopic
import lila.core.user.{ Count, KidMode, Plan, User, UserEnabled }
import lila.core.userId.{ UserId, UserName }

class AppealSelectionTest extends munit.FunSuite:
  import AppealTopic.*

  private val user = User(
    id = UserId("appealtest"),
    username = UserName("AppealTest"),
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
  private val clean = UserStatus(user, false, false, Nil, modClosed = false)
  private val warned = clean.copy(modActions = List("modMessage"))
  private val empty = UserAppeals(Map.empty)

  private def thread(topic: AppealTopic, status: Appeal.Status) =
    val at = nowInstant
    UserAppeals(Map(topic -> Appeal(Appeal.Id("thread01"), user.id, topic, Vector.empty, status, at, at, at)))

  test("account closure appeals require moderator action"):
    val disabled = clean.copy(user = user.copy(enabled = UserEnabled.No))
    assertEquals(AppealTopicApi.select(disabled, empty), None)
    assertEquals(AppealTopicApi.select(disabled, thread(close, Appeal.Status.read)), None)
    assertEquals(AppealTopicApi.unmark(disabled, close), None)
    assertEquals(AppealTopicApi.select(disabled.copy(playban = true), empty), Some(play))
    val moderated = disabled.copy(modClosed = true)
    assertEquals(AppealTopicApi.select(moderated, empty), Some(close))
    assertEquals(AppealTopicApi.select(moderated, thread(close, Appeal.Status.closed)), None)

  test("a recent warning permits a first appeal without marking the account"):
    assert(warned.isClean)
    assertEquals(AppealTopicApi.select(warned, empty), Some(warning))
    assertEquals(AppealTopicApi.select(clean, empty), None)

  test("a warning cannot reopen a closed discussion or displace an existing thread"):
    assertEquals(AppealTopicApi.select(warned, thread(warning, Appeal.Status.closed)), None)
    assertEquals(AppealTopicApi.select(clean, thread(warning, Appeal.Status.read)), Some(warning))
    assertEquals(AppealTopicApi.select(warned, thread(legacy, Appeal.Status.read)), Some(legacy))

  test("active sanctions take priority over a new warning discussion"):
    val both = warned.copy(modActions = List("modMessage", "chatTimeout"))
    assertEquals(AppealTopicApi.select(both, empty), Some(chat))
    assertEquals(AppealTopicApi.select(both, thread(chat, Appeal.Status.closed)), Some(warning))
    assertEquals(AppealTopicApi.select(warned.copy(playban = true), empty), Some(play))
