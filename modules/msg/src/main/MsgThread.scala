package lila.msg

import lila.core.LightUser

case class MsgThread(
    id: MsgThread.Id,
    user1: UserId,
    user2: UserId,
    lastMsg: Msg.Last,
    del: Option[List[UserId]] = None,
    maskFor: Option[UserId] = None,
    maskWith: Option[Msg.Last] = None,
    preview: Map[String, Msg.Last] = Map.empty
):

  def users = List(user1, user2)

  def other(userId: UserId): UserId = if user1 == userId then user2 else user1
  def other(using me: Me): UserId = other(me.userId)
  def other(user: LightUser): UserId = other(user.id)

  def delBy(userId: UserId) = del.exists(_ contains userId)

  def visibleLast(user: UserId): Msg.Last =
    preview.getOrElse(user.value, if maskFor.contains(user) then maskWith.getOrElse(lastMsg) else lastMsg)

  def isPriority =
    !lastMsg.read && {
      user1 == UserId.lichess || user2 == UserId.lichess
    }

object MsgThread:

  /** Match the same personal preview, team mask and fallback that MsgJson renders. */
  private[msg] def unreadFor(user: UserId): lila.db.dsl.Bdoc =
    import lila.db.dsl.{ *, given }
    val personal = s"preview.$user"
    def unread(field: String) = $doc(
      s"$field.read" -> false,
      s"$field.deleted".$ne(true),
      s"$field.user".$ne(user)
    )
    $or(
      unread(personal),
      $doc(personal.$exists(false), "maskFor" -> user) ++ unread("maskWith"),
      $doc(personal.$exists(false)) ++ unread("lastMsg") ++
        $or($doc("maskFor".$ne(user)), $doc("maskWith.user".$exists(false)))
    )

  opaque type Id = String
  object Id extends OpaqueString[Id]

  case class WithMsgs(thread: MsgThread, msgs: List[Msg])

  case class WithContact(thread: MsgThread, contact: LightUser)

  case class Unread(thread: MsgThread)

  val idSep = '/'

  def id(u1: UserId, u2: UserId): Id = Id:
    val (user1, user2) = sortUsers(u1, u2)
    s"$user1$idSep$user2"

  def make(u1: UserId, u2: UserId, msg: Msg, maskFor: Option[UserId], maskWith: Option[Msg.Last]): MsgThread =
    val (user1, user2) = sortUsers(u1, u2)
    MsgThread(
      id = id(user1, user2),
      user1 = user1,
      user2 = user2,
      lastMsg = msg.asLast,
      maskFor = maskFor,
      maskWith = maskWith
    )

  private def sortUsers(u1: UserId, u2: UserId): (UserId, UserId) =
    if u1.value < u2.value then (u1, u2) else (u2, u1)
