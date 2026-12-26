package lila.msg

import org.apache.pekko.stream.Materializer
import reactivemongo.pekkostream.cursorProducer
import lila.db.dsl.{ *, given }

/** Retain the two routing IDs of a direct conversation and the original audience of group messages. Changing
  * either would change access to the peer's history.
  */
private[msg] final class MsgErasure(messages: Coll, threads: Coll, groups: Coll, organization: Coll)(using
    Executor,
    Materializer
):
  private val content = List(
    "history",
    "attachments",
    "card",
    "reply",
    "pinnedAt",
    "editedAt",
    "reactions",
    "requestDigest",
    "welcomeUser",
    "deliveryTo",
    "dispatchTo",
    "dispatchAt",
    "forwarded"
  )

  // Keep these infrequent operations off the full message history. Index only
  // records with an optional field so plain messages pay for the author key alone.
  private def ensureIndexes: Funit =
    import reactivemongo.api.indexes.{ Index, IndexType }
    List("user", "reply.user", "reactions.user", "card.poll.votes.user").sequentiallyVoid: field =>
      messages.indexesManager.ensure(Index(Seq(field -> IndexType.Ascending), sparse = field != "user")).void

  def apply(id: UserId): Funit = for
    _ <- ensureIndexes
    _ <- messages.update.one(
      $and(
        $or(
          $doc("user" -> id),
          $doc("_id".$startsWith(s"welcome:$id:"), "tid" -> GlobalChat.id, "user" -> UserId.lichess)
        ),
        $or(
          (List($doc("deletedAt".$exists(false)), $doc("text".$ne(""))) ++ content
            .map(k => $doc(k.$exists(true))))*
        )
      ),
      $set("text" -> "", "deletedAt" -> nowInstant) ++ $unset(content) ++ $inc("revision" -> 1),
      multi = true
    )
    // A quoted excerpt on another author's message is a separate copy.
    _ <- messages.update.one($doc("reply.user" -> id), $unset("reply") ++ $inc("revision" -> 1), multi = true)
    _ <- List("reactions", "card.poll.votes").sequentiallyVoid: field =>
      messages.update
        .one(
          $doc(s"$field.user" -> id),
          $pull(field -> $doc("user" -> id)) ++ $inc("revision" -> 1),
          multi = true
        )
        .void
    _ <- messages.update.one($doc("deliveryTo" -> id), $unset("deliveryTo"), multi = true)
    _ <- direct(id)
    _ <- rooms(id)
    _ <- organization.delete.one($doc("owner" -> id), limit = Some(0))
  yield ()

  private def redact(doc: Bdoc): Bdoc =
    doc ++ $doc("text" -> "", "deleted" -> true, "read" -> true)

  private def previews(row: Bdoc, key: String, id: UserId): Bdoc =
    row
      .child(key)
      .fold($empty): map =>
        map.elements.foldLeft($empty): (out, item) =>
          if item.name == id.value then out
          else
            map
              .child(item.name)
              .filter(_.string("user").contains(id.value))
              .fold(out): last =>
                out ++ $doc(s"$key.${item.name}" -> redact(last))

  private def direct(id: UserId) = threads
    .find($doc("users" -> id))
    .cursor[Bdoc]()
    .documentSource()
    .mapAsync(1): row =>
      val clear = List(s"preview.$id", "notifyId", "notifyAt") ++
        row.string("maskFor").contains(id.value).so(List("maskFor", "maskWith"))
      val fields = List("lastMsg", "maskWith")
        .filterNot(clear.contains)
        .foldLeft(previews(row, "preview", id)): (out, key) =>
          row
            .child(key)
            .filter(_.string("user").contains(id.value))
            .fold(out): last =>
              out ++ $doc(key -> redact(last))
      update(threads, row, $addToSet("del" -> id) ++ $unset(clear) ++ (!fields.isEmpty).so($set(fields)))
    .run()
    .void

  private def rooms(id: UserId): Funit =
    val roles = List("users", "admins", "requests", "hidden", "removed", "blocked")
    // Former members can still be the author shown in another reader's preview.
    val authors = $doc(
      "$map" -> $doc(
        "input" -> $doc("$objectToArray" -> $doc("$ifNull" -> $arr("$previews", $empty))),
        "in" -> "$$this.v.user"
      )
    )
    val selector = $or(
      (roles.map(k => $doc(k -> id)) ++ List(
        $doc(s"suspended.$id".$exists(true)),
        $doc(s"previews.$id".$exists(true)),
        $expr($doc("$in" -> $arr(id, authors)))
      ))*
    )
    groups
      .find(selector)
      .cursor[Bdoc]()
      .documentSource()
      .mapAsync(1): row =>
        def remaining(field: String) = row.getAsTry[List[UserId]](field).get.filterNot(_ == id)
        val users = remaining("users")
        val admins = MsgGroup.remainingAdmins(remaining("admins"), users)
        val fields = $doc("users" -> users, "admins" -> admins) ++ previews(row, "previews", id)
        val pull = $doc("requests" -> id, "hidden" -> id, "removed" -> id, "blocked" -> id)
        update(
          groups,
          row,
          $set(fields) ++ $doc("$pull" -> pull) ++
            $unset(s"previews.$id", s"suspended.$id") ++ $inc("version" -> 1)
        )
      .run()
      .void

  // Never replace a newer preview or undo a membership change. An interrupted
  // deletion stays scheduled, so a concurrent write can safely force a retry.
  private def update(coll: Coll, row: Bdoc, change: Bdoc): Funit =
    val unchanged = $expr($doc("$eq" -> $arr("$$ROOT", $doc("$literal" -> row))))
    coll.update
      .one($id(row.string("_id").get) ++ unchanged, change)
      .flatMap: result =>
        if result.n == 1 then funit else fufail("Conversation changed during account deletion")
