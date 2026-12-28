package lila.msg

import org.apache.pekko.stream.scaladsl.*
import reactivemongo.pekkostream.cursorProducer

import lila.common.{ Bus, LilaStream }
import lila.common.Json.given
import lila.core.msg.{ PostResult, IdText }
import lila.core.relation.Relations
import lila.db.dsl.{ *, given }
import lila.core.perm.Granter

final class MsgApi(
    colls: MsgColls,
    contactApi: ContactApi,
    userApi: lila.core.user.UserApi,
    userRepo: lila.core.user.UserRepo,
    prefApi: lila.core.pref.PrefApi,
    lightUserApi: lila.core.user.LightUserApi,
    relationApi: lila.core.relation.RelationApi,
    json: MsgJson,
    notifier: MsgNotify,
    media: MsgMedia,
    security: MsgSecurity,
    shutupApi: lila.core.shutup.ShutupApi,
    attachments: lila.memo.Attachments,
    ircApi: lila.core.irc.IrcApi
)(using Executor, org.apache.pekko.stream.Materializer)
    extends lila.core.msg.MsgApi:

  val msgsPerPage = MaxPerPage(100)
  val inboxSize = 50
  val contactsPerPage = 30

  import BsonHandlers.{ *, given }

  // Keep the receipt envelope for both clients, but disclose text only to eligible participants.
  def pendingDelivery(using me: Me) = colls.deliveryIndex >> colls.msg
    .find($doc("deliveryTo" -> me.userId, "del".$ne(me.userId), "deletedAt".$exists(false)))
    .sort($sort.asc("date"))
    .cursor[Msg]()
    .list(100)
    .flatMap: rows =>
      import play.api.libs.json.Json
      security.may
        .deliverySenders(rows.iterator.map(_.user).toSet, me.userId)
        .map: allowed =>
          Json.obj(
            "msgs" -> rows.map(m =>
              Json.obj("user" -> m.user, "id" -> m.id).add("text" -> allowed(m.user).option(m.text))
            )
          )

  private def selectMyThreads(using me: Me) = $doc("users" -> me.userId) ++ selectNotDeleted

  def contactThreads(before: Option[InboxCursor], max: Int, filter: Bdoc = $empty)(using
      me: Me
  ): Fu[List[MsgThread]] =
    val personal = s"preview.${me.userId}"
    val noPersonal = $doc(personal.$exists(false))
    // Each row belongs to exactly one of the three preview sources rendered to this viewer.
    // Limit each ordered query before merging so large inboxes need bounded application memory.
    val sources = List(
      personal -> $doc(personal.$exists(true)),
      "maskWith" -> (noPersonal ++ $doc("maskFor" -> me.userId, "maskWith.user".$exists(true))),
      "lastMsg" -> (noPersonal ++ $or($doc("maskFor".$ne(me.userId)), $doc("maskWith.user".$exists(false))))
    )
    sources
      .traverse { (source, matches) =>
        val date = s"$source.date"
        colls.thread
          .find($and(selectMyThreads, filter, matches, before.so(_.filter(date))))
          .sort($doc(date -> -1, "_id" -> -1))
          .cursor[MsgThread]()
          .list(max)
      }
      .map(
        _.flatten
          .sortBy(t => t.visibleLast(me.userId).date.toEpochMilli -> t.id.value)(using
            Ordering.Tuple2[Long, String].reverse
          )
          .distinctBy(_.id) // A concurrent send can move a thread between preview sources.
          .take(max)
      )

  def collectionThreads(ids: List[UserId], unread: Boolean, before: Option[InboxCursor], max: Int)(using
      me: Me
  ): Fu[List[MsgThread]] =
    val selected = $inIds(ids.map(MsgThread.id(me, _)))
    contactThreads(before, max, if unread then $or(selected, MsgThread.unreadFor(me.userId)) else selected)

  def canMessageFromProfile(orig: UserId, dest: UserId, blocked: Fu[Boolean]): Fu[Boolean] =
    contactApi.contacts(orig, dest).flatMapz(security.may.fromProfile(_, blocked))

  // Profile rendering already loaded both accounts.
  def canMessageFromProfile(
      orig: lila.core.user.User,
      dest: lila.core.user.User,
      blocked: Fu[Boolean]
  ): Fu[Boolean] =
    security.may.fromProfile(Contacts(Contact.fromUser(orig), Contact.fromUser(dest)), blocked)

  def convoWithMe(username: UserStr, before: Option[InboxCursor] = None)(using me: Me): Fu[Option[MsgConvo]] =
    val userId = username.id
    val threadId = MsgThread.id(me, userId)
    userId
      .isnt(me)
      .so:
        lightUserApi.async(userId).flatMapz { contact =>
          for
            batch <- threadMsgsFor(threadId, me, before)
            msgs = batch.take(msgsPerPage.value)
            pinned <- colls.pinnedIndex >> colls.msg
              .find(
                $doc(
                  "tid" -> threadId,
                  "del".$ne(me.userId),
                  "deletedAt".$exists(false),
                  "pinnedAt".$exists(true)
                )
              )
              .sort($sort.desc("pinnedAt"))
              .cursor[Msg]()
              .list(3)
            relations <- relationApi.fetchRelations(me, userId)
            postable <- security.may.post(me, userId)
            details <- Granter(_.PublicMod).optionFu(fetchContactDetailsForMods(userId))
            media <- (msgs ++ pinned)
              .filter(_.attachments.nonEmpty)
              .distinctBy(_.user)
              .traverse: m =>
                mediaAllowed(m.user, m.recipient(me, userId)).map(ok => Option.when(ok)(m.user))
          yield
            val allowed = media.flatten.toSet
            def redact(items: List[Msg]) = items
              .map(m => if m.attachments.nonEmpty && !allowed(m.user) then m.copy(attachments = Nil) else m)
            MsgConvo(
              contact,
              redact(msgs),
              relations,
              postable,
              details,
              redact(pinned),
              InboxCursor.next(msgs, batch.size > msgs.size)
            ).some
        }

  private def fetchContactDetailsForMods(userId: UserId): Fu[ContactDetailsForMods] = for
    kid <- userApi.isKid(userId)
    pref <- prefApi.getMessage(userId)
  yield ContactDetailsForMods(kid, pref == lila.core.pref.Message.ALWAYS)

  def delete(username: UserStr)(using me: Me): Funit =
    colls.dispatchIndexes >> attachments.transaction { tx =>
      MsgStore(tx.collection(colls.msg.name), tx.collection(colls.thread.name)).hideThread(me, username.id)
    } >> notifier
      .onRead(me, username.id)
      .map: _ =>
        Bus.pub(
          lila.core.socket.SendTo(
            me,
            lila.core.socket
              .makeMessage("msgThreadRemoved", play.api.libs.json.Json.obj("user" -> username.id))
          )
        )

  def post(
      orig: UserId,
      dest: UserId,
      text: String,
      multi: Boolean = false,
      date: Instant = nowInstant,
      ignoreSecurity: Boolean = false
  ): Fu[PostResult] = postWithMeta(orig, dest, text, multi, date, ignoreSecurity)

  private[msg] def postWithMeta(
      orig: UserId,
      dest: UserId,
      text: String,
      multi: Boolean = false,
      date: Instant = nowInstant,
      ignoreSecurity: Boolean = false,
      messageId: Option[String] = None,
      reply: Option[Msg.Quote] = None,
      forwarded: Boolean = false,
      attachmentIds: List[String] = Nil,
      requestDigest: Option[String] = None,
      forwardSource: Option[(UserId, Msg)] = None,
      card: Option[MsgCard] = None
  ): Fu[PostResult] =
    if lila.core.security.SubmissionPolicy.blocked(text) then
      lila.mon.submission.blocked("msg").increment()
      return fuccess(PostResult.UnsafeLink)
    val hasBoard = card.exists(_.boards.nonEmpty)
    orig
      .isnt(dest)
      .so(Msg.make(text, orig, date, attachmentIds, hasBoard))
      .fold(fuccess(PostResult.Invalid)) { msgPre =>
        val threadId = MsgThread.id(orig, dest)
        for
          contacts <- contactApi.contacts(orig, dest).orFail(s"Missing convo contact user $orig->$dest")
          isNew <- colls.thread.exists($id(threadId)).not
          verdict <-
            if ignoreSecurity then fuccess(MsgSecurity.Ok)
            else
              security.can.post(
                contacts,
                msgPre.text,
                isNew,
                unlimited = multi,
                hasNonTextContent = attachmentIds.nonEmpty || hasBoard
              )
          _ = lila.mon.msg.post(verdict.toString, isNew = isNew, multi = multi).increment()
          res <- verdict match
            case MsgSecurity.Limit => fuccess(PostResult.Limited)
            case MsgSecurity.Spam | MsgSecurity.Dirt =>
              fufail(lila.core.security.SubmissionRejected("contentBlocked"))
            case _: MsgSecurity.Reject => fuccess(PostResult.Bounced)
            case _: MsgSecurity.Send if attachmentIds.nonEmpty && contacts.hasKid =>
              fufail(lila.core.security.SubmissionRejected("privateTextOnly"))
            case send: MsgSecurity.Send =>
              val msg =
                msgPre.copy(
                  id = messageId.getOrElse(msgPre.id),
                  reply = reply,
                  forwarded = forwarded,
                  card = card,
                  requestDigest = requestDigest
                )
              def publish = attachments.transaction { tx =>
                val store = MsgStore(tx.collection(colls.msg.name), tx.collection(colls.thread.name))
                attachmentIds.nonEmpty.so(
                  contactApi.guardMedia(tx, List(orig, dest)) >> requireMedia(orig, dest) >>
                    forwardSource.so((peer, source) => media.guardForward(tx, orig, peer.value, source)) >>
                    attachments.prepare(orig, s"msg/$dest", msg.id, 0, attachmentIds, transaction = Some(tx))
                ) >> store.publishDirect(msg, dest, multi, send.mute)
              }
              for
                // A racing first writer may win the unique thread upsert. Retry with a fresh transaction.
                _ <- colls.dispatchIndexes >> publish.recoverWith(lila.db.recoverDuplicateKey(_ => publish))
                _ = if !send.mute then notifier.onPost(threadId)
                _ <- dispatch(msg.id)
              yield
                import MsgSecurity.*
                if send == Ok && !multi then
                  shutupApi.privateMessage(orig, dest, text)
                  if List(orig, dest).has(UserId.broadcaster) then
                    val topicUser = if orig == UserId.broadcaster then dest else orig
                    ircApi.broadcasterDm(topicUser, orig, msg.text)
                PostResult.Success
        yield res
      }

  private[msg] def recoverDispatch(): Funit = colls.dispatchIndexes >> colls.msg
    .find($doc("dispatchAt".$lte(nowInstant)), Some($id(true)))
    .cursor[Bdoc]()
    .list(100)
    .flatMap(
      _.flatMap(_.string("_id")).sequentiallyVoid(id =>
        dispatch(id)
          .recover { case scala.util.control.NonFatal(e) =>
            logger.error("Direct message socket retry failed", e)
          }
      )
    )

  private def dispatch(id: String): Funit =
    import lila.core.socket.{ SendTo, makeMessage }
    import play.api.libs.json.Json
    colls.msg
      .findAndUpdateSimplified[Bdoc](
        $id(id) ++ $doc("dispatchAt".$lte(nowInstant)),
        $set("dispatchAt" -> nowInstant.plusSeconds(60))
      )
      .flatMapz: row =>
        val msg = BsonHandlers.msgHandler.read(row)
        val dest = row.getAsTry[UserId]("dispatchTo").get
        val hidden = row.getAsOpt[List[UserId]]("del").getOrElse(Nil)
        for
          visible <- withVisibleMedia(msg, msg.user, dest)
          rendered <- json.timelineMsg(visible)
          allowed <- security.may.deliver(msg.user, dest)
          _ = if allowed then
            List(msg.user -> dest, dest -> msg.user)
              .filterNot(pair => hidden.contains(pair._1))
              .foreach: (viewer, peer) =>
                if viewer == dest then Bus.pub(SendTo(dest, makeMessage("msgNew", rendered)))
                Bus.pub(
                  SendTo(
                    viewer,
                    makeMessage("msgChanged", Json.obj("user" -> peer, "msg" -> rendered, "kind" -> "new"))
                  )
                )
          done =
            if allowed then $unset("dispatchAt", "dispatchTo")
            else $unset("dispatchAt", "dispatchTo", "deliveryTo")
          _ <- colls.msg.update.one($id(id), done)
        yield ()

  private[msg] def withVisibleMedia(msg: Msg, first: UserId, second: UserId): Fu[Msg] =
    if msg.attachments.isEmpty then fuccess(msg)
    else
      mediaAllowed(msg.user, msg.recipient(first, second)).map(ok =>
        if ok then msg else msg.copy(attachments = Nil)
      )

  def messagePreviews(
      recipient: UserId,
      senders: Set[UserId],
      forceKid: Boolean
  ): Fu[lila.core.msg.MessagePreviews] =
    security.may.messagePreviews(recipient, senders, forceKid)

  def adultParticipants(orig: UserId, dest: UserId): Fu[Boolean] =
    contactApi
      .contacts(orig, dest)
      .map(_.exists(pair => pair.activeAdults))

  def mediaAllowed(orig: UserId, dest: UserId): Fu[Boolean] = media.direct(orig, dest)
  def requireMedia(orig: UserId, dest: UserId): Funit = media.requireDirect(orig, dest)

  def setRead(userId: UserId, contactId: UserId): Funit =
    val threadId = MsgThread.id(userId, contactId)
    colls.thread
      .updateField(
        $id(threadId) ++ $doc("lastMsg.user" -> contactId),
        "lastMsg.read",
        true
      )
      .flatMap: res =>
        (res.nModified > 0).so(notifier.onRead(userId, contactId))

  def postPreset(destId: UserId, preset: lila.core.msg.MsgPreset): Fu[PostResult] =
    systemPost(destId, preset.text)

  def systemPost(destId: UserId, text: String) =
    userRepo.ensureSystemUser().addEffect(_ => lightUserApi.invalidate(UserId.lichess)) >>
      post(UserId.lichess, destId, text, multi = true, ignoreSecurity = true)

  def multiPost(destSource: Source[UserId, ?], text: String)(using me: Me): Fu[Int] =
    val now = nowInstant // same timestamp on all
    destSource
      .filterNot(_.is(me))
      .mapAsync(4):
        post(me, _, text, multi = true, date = now)
          .logFailure(logger)
          .recoverDefault(PostResult.Invalid)
      .runWith(LilaStream.sinkCount)

  def cliMultiPost(orig: UserStr, dests: Seq[UserId], text: String): Fu[String] =
    userApi
      .me(orig)
      .flatMap:
        case None => fuccess(s"Unknown sender $orig")
        case Some(me) => multiPost(Source(dests), text)(using me).inject("done")

  def recentByForMod(user: User, nb: Int): Fu[List[ModMsgConvo]] =
    colls.thread
      .aggregateList(nb): framework =>
        import framework.*
        Match($doc("users" -> user.id)) -> List(
          Sort(Descending("lastMsg.date")),
          Limit(nb),
          UnwindField("users"),
          Match($doc("users".$ne(user.id))),
          PipelineOperator:
            $lookup.simple(
              from = colls.msg,
              as = "msgs",
              local = "_id",
              foreign = "tid",
              pipe = List(
                $doc("$sort" -> $sort.desc("date")),
                $doc("$limit" -> 11),
                $doc("$project" -> msgProjection)
              )
            )
          ,
          PipelineOperator:
            $lookup.simple(from = userRepo.coll, as = "contact", local = "users", foreign = "_id")
          ,
          UnwindField("contact")
        )
      .flatMap: docs =>
        import userRepo.userHandler
        val convos = for
          doc <- docs
          msgs <- doc.getAsOpt[List[Msg]]("msgs")
          contact <- doc.getAsOpt[User]("contact")
        yield (contact, msgs)
        convos.sequentially: (contact, msgs) =>
          relationApi.fetchRelation(contact.id, user.id).map { relation =>
            ModMsgConvo(contact, msgs.take(10), Relations(relation, none), msgs.length == 11)
          }

  def onUserDelete(del: lila.core.user.UserDelete): Funit =
    colls.deliveryIndex >> MsgErasure(colls.msg, colls.thread, colls.group, colls.organization).apply(
      del.id
    ) >>
      notifier.removeMissingAlerts(del.id)

  def deleteAllBy(user: User): Funit = for
    _ <- colls.dispatchIndexes
    threads <- colls.thread.list[MsgThread]($doc("users" -> user.id))
    _ <- threads.sequentiallyVoid: thread =>
      attachments
        .transaction(tx =>
          MsgStore(tx.collection(colls.msg.name), tx.collection(colls.thread.name))
            .removeDirectThread(thread.id)
        )
        .map(_ => notifier.onThreadRemoval(thread))
  yield ()

  def removeMissingAlerts(user: UserId): Funit = notifier.removeMissingAlerts(user)

  private val msgProjection = $doc("tid" -> false)

  private def threadMsgsFor(threadId: MsgThread.Id, me: User, before: Option[InboxCursor]): Fu[List[Msg]] =
    colls.timelineIndex >> colls.msg
      .find($doc("tid" -> threadId, "del".$ne(me.id)) ++ before.so(_.filter("date")), msgProjection.some)
      .sort($doc("date" -> -1, "_id" -> -1))
      .cursor[Msg]()
      .list(msgsPerPage.value + 1)

  def allMessagesOf(userId: UserId): Source[(String, Instant), ?] =
    colls.thread
      .aggregateWith[Bdoc](readPreference = ReadPref.sec): framework =>
        import framework.*
        List(
          Match($doc("users" -> userId)),
          Project($id(true)),
          PipelineOperator:
            $lookup.pipelineFull(
              from = colls.msg.name,
              as = "msg",
              let = $doc("t" -> "$_id"),
              pipe = List:
                $doc:
                  "$match" ->
                    $expr:
                      $and(
                        $doc("$eq" -> $arr("$user", userId)),
                        $doc("$eq" -> $arr("$tid", "$$t")),
                        excludeTeamMessages
                      )
            )
          ,
          Unwind("msg"),
          Project($doc("_id" -> false, "msg.text" -> true, "msg.date" -> true))
        )
      .documentSource()
      .mapConcat: doc =>
        (for
          msg <- doc.child("msg")
          text <- msg.string("text")
          date <- msg.getAsOpt[Instant]("date")
        yield (text, date)).toList

  def msgsToReport(from: UserId, onlyIds: Option[List[lila.core.msg.ID]] = None)(using
      me: Me
  ): Fu[List[IdText]] =
    colls.msg
      .find(
        $doc("tid" -> MsgThread.id(from, me.userId), "user" -> from.id) ++ onlyIds.so($inIds),
        $doc("text" -> true).some
      )
      .sort($sort.desc("date"))
      .cursor[Bdoc]()
      .list(200)
      .map: docs =>
        for
          doc <- docs
          text <- doc.getAsOpt[String]("text")
          id <- doc.getAsOpt[String]("_id")
        yield IdText(id, text)

  private val excludeTeamMessages = $doc:
    "$not" -> $doc:
      "$regexMatch" -> $doc(
        "input" -> "$text",
        "regex" -> "You received this because you are (subscribed to messages|part) of the team"
      )

  // include responses from the other user
  def modFullCommsExport(userId: UserId): Source[(MsgThread.Id, NonEmptyList[Msg]), ?] =
    colls.thread
      .aggregateWith[Bdoc](readPreference = ReadPref.sec): framework =>
        import framework.*
        List(
          Match($doc("users" -> userId)),
          Sort(Descending("lastMsg.date")),
          Project($id(true)),
          PipelineOperator:
            $lookup.pipelineFull(
              from = colls.msg.name,
              as = "msgs",
              let = $doc("t" -> "$_id"),
              pipe = List(
                $doc(
                  "$match" ->
                    $expr:
                      $and(
                        $doc("$eq" -> $arr("$tid", "$$t")),
                        excludeTeamMessages
                      )
                ),
                $doc("$sort" -> $sort.desc("date"))
              )
            )
        )
      .documentSource()
      .mapConcat: doc =>
        (for
          tid <- doc.getAsOpt[MsgThread.Id]("_id")
          // filter conversation where only team messages where sent
          msgs <- doc.getAsOpt[NonEmptyList[Msg]]("msgs")
        yield (tid, msgs)).toList
