package lila.msg

import lila.db.dsl.{ *, given }

/** Atomic message persistence; participant selectors are mandatory at this boundary. */
private[msg] final class MsgStore(msgs: Coll, threads: Coll)(using Executor):
  import BsonHandlers.given

  def visible(me: UserId, contact: UserId): Bdoc =
    $doc("tid" -> MsgThread.id(me, contact), "del".$ne(me))

  /** Bind old date-only previews before a mutation. Equal timestamps are resolved separately for each viewer
    * using their visible history and stored excerpt, with a stable tie break.
    */
  def bindLegacy(me: UserId, contact: UserId, dates: List[Instant]): Funit =
    val tid = MsgThread.id(me, contact)
    val fields = List("lastMsg", "maskWith", s"preview.$me", s"preview.$contact")
    val legacy =
      fields.map(f => $doc(s"$f.id".$exists(false), s"$f.user".$exists(true), s"$f.date".$in(dates)))
    threads
      .one[MsgThread]($id(tid) ++ $or(legacy*))
      .flatMapz: thread =>
        val entries = List(
          ("lastMsg", Some(thread.lastMsg), Option.empty[UserId]),
          ("maskWith", thread.maskWith, thread.maskFor),
          (s"preview.$me", thread.preview.get(me.value), Some(me)),
          (s"preview.$contact", thread.preview.get(contact.value), Some(contact))
        )
        entries.sequentiallyVoid: (field, last, viewer) =>
          last
            .filter(m => m.id.isEmpty && dates.contains(m.date))
            .so: m =>
              val sel =
                $doc("tid" -> tid, "user" -> m.user, "date" -> m.date) ++ viewer.so(u => $doc("del".$ne(u)))
              def newest(q: Bdoc) = msgs.find(q).sort($sort.desc("_id")).one[Msg]
              val excerpt = if m.deleted then $doc("deletedAt".$exists(true))
              else $doc("text".$regex("^" + java.util.regex.Pattern.quote(m.text), ""))
              newest(sel ++ excerpt)
                .flatMap:
                  case None => newest(sel)
                  case found => fuccess(found)
                .flatMapz: actual =>
                  threads.update
                    .one(
                      $id(tid) ++ $doc(
                        s"$field.id".$exists(false),
                        s"$field.date" -> m.date,
                        s"$field.user" -> m.user
                      ),
                      $set(s"$field.id" -> actual.id)
                    )
                    .void

  /** Both collections belong to the caller's Mongo transaction. Serializing on the thread also orders a
    * simultaneous delete and an initial send by either participant.
    */
  def publishDirect(msg: Msg, dest: UserId, multi: Boolean, muted: Boolean): Funit =
    val orig = msg.user
    val tid = MsgThread.id(orig, dest)
    val initial = BsonHandlers.writeThread(
      MsgThread.make(orig, dest, msg, multi.option(orig), None),
      List(multi.option(orig), muted.option(dest)).flatten
    )
    val pendingAlert =
      if muted then $empty else $doc("notifyAt" -> nowInstant.plusSeconds(5), "notifyId" -> msg.id)
    for
      previous <- threads.findAndUpdateSimplified[MsgThread](
        $id(tid),
        $doc("$setOnInsert" -> (initial ++ pendingAlert)) ++ $inc("serial" -> 1),
        upsert = true
      )
      _ <- msgs.insert.one(
        BsonHandlers.writeMsg(msg, tid) ++ $doc("dispatchAt" -> nowInstant, "dispatchTo" -> dest) ++
          (if muted then $doc("del" -> List(dest)) else $doc("deliveryTo" -> dest))
      )
      _ <- previous
        .filterNot(_.lastMsg.date.isAfter(msg.date))
        .so: thread =>
          val update =
            if muted then $set(s"preview.$orig" -> msg.asLast) ++ $pull("del" -> orig)
            else if multi then
              val mask = if thread.maskFor.contains(orig) then thread.maskWith else Some(thread.lastMsg)
              $set(
                $doc("lastMsg" -> msg.asLast, "maskFor" -> orig, "maskWith" -> mask) ++ pendingAlert
              ) ++ $unset("preview") ++ $pull("del" -> orig)
            else
              $set($doc("lastMsg" -> msg.asLast, "maskWith.date" -> msg.date) ++ pendingAlert) ++
                $unset("maskFor", "maskWith.text", "maskWith.user", "maskWith.read", "preview") ++ $pull(
                  "del".$in(List(orig, dest))
                )
          threads.update.one($id(tid), update).void
    yield ()

  def hideThread(me: UserId, peer: UserId): Funit =
    val tid = MsgThread.id(me, peer)
    for
      locked <- threads.update.one($id(tid), $inc("serial" -> 1) ++ $addToSet("del" -> me))
      _ <- (locked.n > 0).so(msgs.update.one(visible(me, peer), $addToSet("del" -> me), multi = true).void)
    yield ()

  def removeDirectThread(id: MsgThread.Id): Funit =
    for
      _ <- threads.delete.one($id(id), limit = Some(1))
      _ <- msgs.delete.one($doc("tid" -> id), limit = Some(0))
    yield ()

  def canReadAttachment(viewer: UserId, author: UserId, recipient: UserId, parent: String, handle: String)(
      allowed: => Fu[Boolean]
  ): Fu[Boolean] =
    (viewer == author || viewer == recipient).so:
      val peer = if viewer == author then recipient else author
      allowed >>& msgs.exists(
        visible(viewer, peer) ++ $id(parent) ++ $doc(
          "user" -> author,
          "attachments" -> handle,
          "deletedAt".$exists(false)
        )
      )

  def save(me: UserId, contact: UserId, old: Msg, next: Msg, hide: Boolean): Fu[Boolean] =
    saveVisible(visible(me, contact), me, old, next, hide)

  def saveVisible(selector: Bdoc, me: UserId, old: Msg, next: Msg, hide: Boolean): Fu[Boolean] =
    msgs.update
      .one(
        selector ++ $id(old.id) ++ (if old.revision == 0 then
                                      $or($doc("revision" -> 0), $doc("revision".$exists(false)))
                                    else $doc("revision" -> old.revision)),
        if hide then $addToSet("del" -> me)
        else
          $set(
            $doc(
              "text" -> next.text,
              "history" -> next.history,
              "card" -> next.card,
              "attachments" -> next.attachments,
              "reactions" -> next.reactions,
              "revision" -> next.revision,
              "editedAt" -> next.editedAt,
              "deletedAt" -> next.deletedAt,
              "pinnedAt" -> next.pinnedAt
            )
          ) ++ {
            val unset = $doc(
              "pinnedAt" -> next.pinnedAt.isEmpty.option(1),
              "deliveryTo" -> next.deletedAt.nonEmpty.option(1),
              "card" -> (old.card.nonEmpty && next.card.isEmpty).option(1)
            )
            if unset.isEmpty then $empty else $doc("$unset" -> unset)
          }
      )
      .map(_.nModified > 0)

  def remove(selector: Bdoc, msg: Msg): Funit =
    val revision = if msg.revision == 0 then $or($doc("revision" -> 0), $doc("revision".$exists(false)))
    else $doc("revision" -> msg.revision)
    msgs.delete
      .one(selector ++ $id(msg.id) ++ revision, limit = Some(1))
      .flatMap: result =>
        if result.n == 1 then funit else fufail(MsgActionError("conflict"))

  def acknowledge(me: UserId, contact: UserId, ids: List[String], read: Boolean, at: Instant): Fu[List[Msg]] =
    val selector = visible(me, contact) ++ $inIds(ids) ++ $doc("user" -> contact, "deletedAt".$exists(false))
    for
      _ <- msgs.update.one(
        selector ++ $doc("deliveredAt".$exists(false)),
        $set("deliveredAt" -> at) ++ $unset("deliveryTo"),
        multi = true
      )
      _ <-
        if read then
          msgs.update.one(selector ++ $doc("readAt".$exists(false)), $set("readAt" -> at), multi = true).void
        else funit
      saved <- msgs.find(selector).cursor[Msg]().list(100)
      _ <- saved
        .maxByOption(_.date)
        .so: last =>
          threads.update
            .one(
              $id(MsgThread.id(me, contact)) ++ $doc("lastMsg.id" -> last.id),
              $set(
                $doc("lastMsg.deliveredAt" -> last.deliveredAt) ++ last.readAt
                  .so(at => $doc("lastMsg.readAt" -> at))
              )
            )
            .void
    yield saved

  def markThreadRead(me: UserId, contact: UserId, messages: List[Msg]): Fu[Boolean] =
    if messages.isEmpty then fuFalse
    else
      def mark(field: String) = threads.update
        .one(
          $id(MsgThread.id(me, contact)) ++ $doc(s"$field.user" -> contact) ++
            $doc(s"$field.id".$in(messages.map(_.id))),
          $set(s"$field.read" -> true)
        )
        .map(_.nModified > 0)
      for
        _ <- bindLegacy(me, contact, messages.map(_.date))
        last <- mark("lastMsg")
        _ <- mark(s"preview.$me")
      yield last
