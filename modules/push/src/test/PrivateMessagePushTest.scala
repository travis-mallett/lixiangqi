package lila.push

import lila.core.{ AccountTitle, LightUser }
import lila.core.notify.NotificationContent.PrivateMessage

class PrivateMessagePushTest extends munit.FunSuite:
  private val recipient = UserId("alice")

  test("the public service title preserves the recipient and direct message route"):
    val message: PrivateMessage = PrivateMessage(UserId.lichess, "Welcome")
    val data = PushApi.Data.privateMessage(recipient, message, LightUser.fallback(UserName.lichess))
    assertEquals(data.title, "LiXiangQi")
    assertEquals(data.body, message.text)
    assertEquals(data.key, Key.privateMessage)
    assertEquals(data.payload.userId, Some(recipient))
    assertEquals(data.payload.userData.toMap, Map("type" -> "newMessage", "threadId" -> "lichess"))
    val mobile = FirebasePush.makeMobilePayload(data, inbox = true)
    assertEquals((mobile \ "notification" \ "title").as[String], "LiXiangQi")
    assertEquals((mobile \ "data" \ "lichess.threadId").as[String], "lichess")
    assertEquals((mobile \ "data" \ "lichess.account").as[String], recipient.value)

  test("group names and titled senders retain their identities"):
    val sender = LightUser.fallback(UserName("LichessClub")).copy(title = Some(AccountTitle.BOT))
    val message: PrivateMessage = PrivateMessage(sender.id, "Hello", Some("club"), Some("lichess"))
    val data = PushApi.Data.privateMessage(recipient, message, sender)
    assertEquals(data.title, "lichess · BOT LichessClub")
    assertEquals(data.payload.userData.toMap, Map("type" -> "newMessage", "threadId" -> "club"))
