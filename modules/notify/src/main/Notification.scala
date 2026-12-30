package lila.notify
import scalalib.ThreadLocalRandom
import reactivemongo.api.bson.Macros.Annotations.Key
import scala.util.control.NonFatal

import scalalib.paginator.Paginator
import lila.notify.Notification.*
import lila.core.notify.{ UnreadCount, NotificationContent }
import lila.core.msg.MessagePreviews

private[notify] case class Notification(
    @Key("_id") id: Notification.Id,
    notifies: UserId,
    content: NotificationContent,
    read: NotificationRead,
    createdAt: Instant,
    expiresAt: Option[Instant] = None
):
  def to = notifies

object Notification:

  opaque type Id = String
  object Id extends OpaqueString[Id]

  opaque type NotificationRead = Boolean
  object NotificationRead extends YesNo[NotificationRead]

  case class AndUnread(pager: Paginator[Notification], unread: UnreadCount):
    // Redact the preview in this response only, preserving the original receipt and page.
    def withMessagePreviews(resolve: Set[UserId] => Fu[MessagePreviews])(using Executor): Fu[AndUnread] =
      import NotificationContent.PrivateMessage
      val messages = pager.currentPageResults.collect:
        case Notification(_, _, msg: PrivateMessage, _, _, _) => msg
      if messages.isEmpty then fuccess(this)
      else
        val direct = messages.iterator.filter(_.thread.isEmpty).map(_.user).toSet
        // The page and its count belong to the recipient even when preview
        // permissions are unavailable. Never show private text without a grant.
        resolve(direct)
          .recover { case NonFatal(error) =>
            lila
              .log("notify")
              .warn(s"Message preview permissions unavailable (${error.getClass.getSimpleName})")
            MessagePreviews.DirectOnly(Set.empty)
          }
          .map:
            case MessagePreviews.All => this
            case MessagePreviews.DirectOnly(allowed) =>
              val page = pager.mapResults: note =>
                note.content match
                  case msg: PrivateMessage if msg.thread.isDefined || !allowed(msg.user) =>
                    note.copy(content = msg.copy(text = "", groupName = None))
                  case _ => note
              copy(pager = page)

  def make[U: UserIdOf](
      to: U,
      content: NotificationContent,
      expiresIn: Option[FiniteDuration] = none
  ): Notification =
    Notification(
      id = ThreadLocalRandom.nextString(8),
      notifies = to.id,
      content = content,
      read = NotificationRead(false),
      createdAt = nowInstant,
      expiresAt = expiresIn.map(nowInstant.plus(_))
    )
