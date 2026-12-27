package lila.notify

import play.api.libs.json.Json

import lila.core.notify.NotificationContent
import lila.core.msg.MessagePreviews
import lila.core.userId.UserId

class NotificationJsonTest extends munit.FunSuite:
  test("notifications expose stable IDs for individual acknowledgements"):
    val handlers = new JSONHandlers(lila.core.LightUser.GetterSync(_ => None))
    import handlers.given
    val notice = Notification.make(UserId("alice"), NotificationContent.ReportedBanned)
    val json = Json.toJson(notice)
    assertEquals((json \ "id").as[String], notice.id.value)
    assertEquals((json \ "type").as[String], "reportedBanned")
    assertEquals((json \ "read").as[Boolean], false)

  test("scoped previews preserve receipts and allow only eligible direct senders"):
    given Executor = scala.concurrent.ExecutionContext.global
    import NotificationContent.PrivateMessage
    val pupil = UserId("student")
    val teacher = UserId("teacher")
    val entries = List(
      PrivateMessage(teacher, "Lesson"),
      PrivateMessage(UserId("peer"), "Earlier text"),
      PrivateMessage(teacher, "Topic", Some("room"), Some("Group name")),
      NotificationContent.ReportedBanned
    ).map(content => Notification.make(pupil, content))
    val original = Notification.AndUnread(
      scalalib.paginator.Paginator.empty[Notification].withCurrentPageResults(entries),
      lila.core.notify.UnreadCount(4)
    )
    original
      .withMessagePreviews: ids =>
        assertEquals(ids, Set(teacher, UserId("peer")))
        fuccess(MessagePreviews.DirectOnly(Set(teacher)))
      .map: view =>
        val rows = view.pager.currentPageResults.toList
        assertEquals(view.unread, original.unread)
        assertEquals(
          rows.map(n => (n.id, n.read, n.createdAt)),
          entries.map(n => (n.id, n.read, n.createdAt))
        )
        assertEquals(rows.head, entries.head)
        assertEquals(rows.last, entries.last)
        assertEquals(rows(1).content, PrivateMessage(UserId("peer"), ""))
        assertEquals(rows(2).content, PrivateMessage(teacher, "", Some("room")))
        assertEquals(original.pager.currentPageResults, entries)

  test("adult previews include direct and group history"):
    given Executor = scala.concurrent.ExecutionContext.global
    import NotificationContent.PrivateMessage
    val sender = UserId("peer")
    val entries = List(
      PrivateMessage(sender, "Direct"),
      PrivateMessage(sender, "Topic", Some("room"), Some("Group name"))
    ).map(content => Notification.make(UserId("adult"), content))
    val original = Notification.AndUnread(
      scalalib.paginator.Paginator.empty[Notification].withCurrentPageResults(entries),
      lila.core.notify.UnreadCount(2)
    )
    original.withMessagePreviews(_ => fuccess(MessagePreviews.All)).map(view => assertEquals(view, original))

  test("group-only pages still check access and preserve the stored notification"):
    given Executor = scala.concurrent.ExecutionContext.global
    import NotificationContent.PrivateMessage
    val teacher = UserId("teacher")
    val group = PrivateMessage(teacher, "Topic", Some("room"), Some("Group name"))
    val note = Notification.make(UserId("student"), group)
    val original = Notification.AndUnread(
      scalalib.paginator.Paginator.empty[Notification].withCurrentPageResults(List(note)),
      lila.core.notify.UnreadCount(1)
    )
    for
      adult <- original.withMessagePreviews(_ => fuccess(MessagePreviews.All))
      child <- original.withMessagePreviews: senders =>
        assert(senders.isEmpty)
        fuccess(MessagePreviews.DirectOnly(Set(teacher)))
    yield
      assertEquals(adult, original)
      assertEquals(
        child.pager.currentPageResults.head,
        note.copy(content = PrivateMessage(teacher, "", Some("room")))
      )
      assertEquals(original.pager.currentPageResults.head, note)

  test("empty pages and unrelated notifications require no messaging lookup"):
    given Executor = scala.concurrent.ExecutionContext.global
    val note = Notification.make(UserId("student"), NotificationContent.ReportedBanned)
    val empty = Notification.AndUnread(
      scalalib.paginator.Paginator.empty[Notification],
      lila.core.notify.UnreadCount(0)
    )
    val page = empty.copy(pager = empty.pager.withCurrentPageResults(List(note)))
    for
      first <- empty.withMessagePreviews(_ => fail("empty page"))
      second <- page.withMessagePreviews(_ => fail("unrelated notification"))
    yield
      assertEquals(first, empty)
      assertEquals(second, page)
