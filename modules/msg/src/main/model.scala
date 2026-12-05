package lila.msg

import lila.core.LightUser
import lila.core.relation.Relations
import lila.core.user.KidMode
import lila.db.dsl.{ *, given }
import play.api.libs.json.Json

/** The second sort key disambiguates rows written in the same millisecond. A time-only boundary is still
  * accepted from installed clients.
  */
case class InboxCursor(before: Instant, id: Option[String]):
  def filter(field: String): Bdoc =
    val older = $doc(field.$lt(before))
    id.fold(older)(value => $or(older, $doc(field -> before, "_id".$lt(value))))

  def json = Json.obj("before" -> before.toEpochMilli, "id" -> id)

object InboxCursor:
  def from(before: Option[Long], id: Option[String]): Option[InboxCursor] =
    before.map(ms => InboxCursor(millisToInstant(ms), id.filter(_.nonEmpty)))

  def next(rows: List[Msg], hasMore: Boolean): Option[InboxCursor] =
    rows.lastOption.filter(_ => hasMore).map(m => InboxCursor(m.date, Some(m.id)))

case class MsgConvo(
    contact: LightUser,
    msgs: List[Msg],
    relations: Relations,
    postable: Boolean,
    contactDetailsForMods: Option[ContactDetailsForMods],
    pinned: List[Msg] = Nil,
    next: Option[InboxCursor] = None
)

case class ModMsgConvo(
    contact: User,
    msgs: List[Msg],
    relations: Relations,
    truncated: Boolean
)

case class ContactDetailsForMods(kid: KidMode, openInbox: Boolean)
