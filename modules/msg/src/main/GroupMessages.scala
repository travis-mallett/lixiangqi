package lila.msg

import lila.db.dsl.{ *, given }

private[msg] object GroupMessages:
  import BsonHandlers.given

  def visible(id: String, user: UserId) = $doc("tid" -> id, "audience" -> user, "del".$ne(user))

  def message(doc: Bdoc, viewer: UserId): Msg = withReceipts(doc, msgHandler.read(doc))(viewer)

  def withReceipts(doc: Bdoc, msg: Msg): UserId => Msg =
    val peers = doc.getAsOpt[List[UserId]]("audience").getOrElse(Nil).filterNot(_ == msg.user)
    def receipt(key: String): UserId => Option[Instant] =
      val dates = doc.getAsOpt[Map[String, Instant]](key).getOrElse(Map.empty)
      val everyone = Option.when(peers.nonEmpty && peers.forall(p => dates.contains(p.value)))(
        peers.map(p => dates(p.value)).max
      )
      viewer => if viewer == msg.user then everyone else dates.get(viewer.value)
    val delivered = receipt("delivered")
    val read = receipt("reads")
    viewer => msg.copy(deliveredAt = delivered(viewer), readAt = read(viewer))
