package lila.msg

import reactivemongo.api.AsyncDriver
import scala.concurrent.Await

import lila.core.user.{ Count, KidMode, Plan, UserEnabled, UserMark, UserMarks }
import lila.db.dsl.{ *, given }

class GlobalChatAccessTest extends munit.FunSuite:
  private def account(name: String) = User(
    id = UserId(name),
    username = UserName(name),
    count = Count(0, 0, 0, 0, 0),
    enabled = UserEnabled.Yes,
    roles = Nil,
    playTime = None,
    createdAt = nowInstant,
    seenAt = None,
    kid = KidMode.No,
    lang = None,
    plan = Plan(0, false, false, None),
    hasEmail = true
  )

  test("global chat posting follows current account state even for a previously eligible member"):
    val user = account("alice")
    def canPost(account: User) = GlobalChat.canPost(using Me(account))
    assert(canPost(user))
    assert(!canPost(user.copy(enabled = UserEnabled.No)))
    assert(!canPost(user.copy(kid = KidMode.Yes)))
    assert(!canPost(user.copy(title = Some(lila.core.AccountTitle.BOT))))
    assert(!canPost(user.copy(marks = UserMarks(List(UserMark.troll)))))

  test("global chat subscriptions, muted mentions and group settings are independent"):
    val uri = sys.env.get("LIXIANGQI_MSG_TEST_URI")
    assume(uri.isDefined)
    given Executor = scala.concurrent.ExecutionContext.global
    given lila.core.config.RateLimit = lila.core.config.RateLimit.No
    def await[A](f: Fu[A]): A = Await.result(f, 30.seconds)
    val driver = new AsyncDriver()
    try
      val name = "global_chat_test_" + java.util.UUID.randomUUID().toString.replace("-", "")
      val db = lila.db.Db("global-chat-test", uri.get.stripSuffix("/") + "/" + name, driver)
      val colls = MsgColls(db)
      require(colls.organization.db.name == name)
      val org = MsgOrganization(colls)
      val room = GlobalChat.id
      val group = "~" + "b" * 32
      val alice = Me(account("alice"))
      val bob = Me(account("bob"))
      val kid = Me(account("chen").copy(kid = KidMode.Yes))
      val mentioned = MsgGroups.mentions("@Alice and @BOB")
      def recipients(users: Set[UserId]) = await(org.globalRecipients(users))
      def set(me: Me, key: String, value: Boolean, chat: String = room) =
        await(org.update(chat, key, value.toString, Nil)(using me))
      try
        val defaults = await(org.snapshot(using alice)) \ "states" \ room
        assert((defaults \ "mute").as[Boolean] && (defaults \ "pin").as[Boolean])
        assert((await(org.snapshot(using kid)) \ "states" \ room).isEmpty)
        assertEquals(recipients(Set.empty), Set.empty[UserId])
        assertEquals(recipients(mentioned), Set(alice.userId, bob.userId))

        set(alice, "mute", false)
        set(bob, "mentions", false)
        assertEquals(recipients(Set.empty), Set(alice.userId))
        assertEquals(recipients(mentioned), Set(alice.userId))
        set(alice, "mute", true)
        set(bob, "mentions", true)
        assertEquals(recipients(Set.empty), Set.empty[UserId])
        assertEquals(recipients(mentioned), Set(alice.userId, bob.userId))

        await(colls.group.insert.one($id(group) ++ $doc("users" -> List(alice.userId, kid.userId))))
        set(alice, "mute", true, group)
        set(alice, "mentions", false, group)
        assert(await(org.muted(alice.userId, group, mentioned = true)))
        assertEquals(recipients(mentioned), Set(alice.userId, bob.userId))
        intercept[MsgActionError](set(bob, "mute", false, group))
        intercept[MsgActionError](set(kid, "mute", false, group))
        await(colls.group.update.one($id(group), $set("users" -> List(bob.userId))))
        intercept[MsgActionError](set(alice, "mute", false, group))
        assert(await(org.muted(alice.userId, group, mentioned = true)))
        set(bob, "mute", true, group)
        assert(await(org.muted(bob.userId, group)))
        assert(!await(org.muted(bob.userId, group, mentioned = true)))
        assertEquals(recipients(mentioned), Set(alice.userId, bob.userId))
        intercept[MsgActionError](set(kid, "mute", false))
        intercept[MsgActionError](set(alice, "pin", false))
        assertEquals(recipients(Set.empty), Set.empty[UserId])
        assert((await(org.snapshot(using kid)) \ "states" \ room).isEmpty)
      finally await(colls.organization.db.drop())
    finally await(driver.close())
