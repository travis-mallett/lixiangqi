package lila.msg

import org.apache.pekko.actor.Cancellable

import lila.common.String.shorten
import lila.core.notify.{ NotifyApi, NotificationContent }
import lila.db.dsl.{ *, given }

final private class MsgNotify(
    colls: MsgColls,
    organization: MsgOrganization,
    contactApi: ContactApi,
    security: MsgSecurity,
    notifyApi: NotifyApi
)(using ec: Executor, scheduler: Scheduler):

  import BsonHandlers.given

  private val delay = 5.seconds

  private val delayed = scalalib.ConcurrentMap[MsgThread.Id, Cancellable](256)

  def onPost(threadId: MsgThread.Id): Unit = schedule(threadId)

  def recoverPending(): Funit = colls.dispatchIndexes >> colls.thread
    .find($doc("notifyAt".$lte(nowInstant)), Some($id(true)))
    .cursor[Bdoc]()
    .list(100)
    .flatMap(
      _.flatMap(_.string("_id")).sequentiallyVoid(id =>
        doNotify(MsgThread.Id(id))
          .recover { case scala.util.control.NonFatal(e) =>
            logger.error("Direct message alert retry failed", e)
          }
      )
    )

  private val pendingGroups = scalalib.ConcurrentMap[(String, UserId, Boolean), Cancellable](256)

  def onGroupPost(id: String, message: Msg, recipients: List[UserId]): Unit =
    val mentions = MsgGroups.mentions(message.text)
    recipients.foreach: recipient =>
      val mentioned = mentions(recipient)
      val key = (id, recipient, mentioned)
      pendingGroups.compute(key): pending =>
        pending.foreach(_.cancel())
        scheduler
          .scheduleOnce(delay) {
            pendingGroups.remove(key)
            colls.group
              .one[Bdoc](
                $id(id) ++ $doc(
                  "users" -> recipient,
                  "hidden".$ne(recipient)
                )
              )
              .flatMapz: room =>
                colls.msg
                  .one[Msg](
                    $id(message.id) ++ $doc(
                      "tid" -> id,
                      "audience" -> recipient,
                      "del".$ne(recipient),
                      s"reads.$recipient".$exists(false),
                      "deletedAt".$exists(false)
                    )
                  )
                  .flatMapz: current =>
                    for
                      muted <- organization.muted(recipient, id, MsgGroups.mentions(current.text)(recipient))
                      latest = room
                        .child("previews")
                        .flatMap(_.child(recipient.value))
                        .flatMap(_.string("id"))
                        .contains(current.id)
                      mentionOverride <- (!muted && !latest && MsgGroups.mentions(current.text)(recipient))
                        .so(organization.muted(recipient, id))
                      adults <- (!muted && (latest || mentionOverride)).so(
                        contactApi.adultIds(List(current.user, recipient))
                      )
                      _ <- (adults.contains(current.user) && adults.contains(recipient)).so(
                        notifyApi.notifyOne(
                          recipient,
                          NotificationContent.PrivateMessage(
                            current.user,
                            shorten(current.text, 40),
                            Some(id),
                            room.string("name"),
                            Some(message.id)
                          )
                        ) >> (colls.group
                          .exists($id(id) ++ $doc("users" -> recipient, "hidden".$ne(recipient))) >>&
                          colls.msg.exists(
                            $id(message.id) ++ $doc(
                              "text" -> current.text,
                              "del".$ne(recipient),
                              "deletedAt".$exists(false),
                              s"reads.$recipient".$exists(false)
                            )
                          )).flatMap: valid =>
                          (!valid).so(
                            notifyApi.remove(
                              recipient,
                              $doc("content.thread" -> id, "content.messageId" -> message.id)
                            )
                          )
                      )
                    yield ()
          }
          .some

  def onRead(userId: UserId, contactId: UserId): Funit =
    // Keep the pending check: it may now represent a newer unread message.
    notifyApi
      .markRead(
        userId,
        $doc(
          "content.type" -> "privateMessage",
          "content.user" -> contactId,
          "content.thread".$exists(false)
        )
      )
      .void

  def onContentChange(recipient: UserId, old: Msg): Funit =
    notifyApi.remove(
      recipient,
      $doc(
        "content.type" -> "privateMessage",
        "content.user" -> old.user,
        "content.thread".$exists(false),
        "content.messageId" -> old.id
      )
    )

  def removeMissingAlerts(user: UserId): Funit = notifyApi.removeMissingMessageAlerts(user, colls.msg)

  def onThreadRemoval(thread: MsgThread): Unit =
    // A later send can already have recreated the conversation. Refresh from its current snapshot.
    thread.users.foreach: viewer =>
      lila.common.Bus.pub(
        lila.core.socket.SendTo(
          viewer,
          lila.core.socket
            .makeMessage("msgInbox", play.api.libs.json.Json.obj("user" -> thread.other(viewer).value))
        )
      )

  private def schedule(threadId: MsgThread.Id): Unit = delayed.compute(threadId): canc =>
    canc.foreach(_.cancel())
    scheduler
      .scheduleOnce(delay):
        delayed.remove(threadId)
        doNotify(threadId).failed.foreach(e => logger.error("Direct message alert dispatch failed", e))
      .some

  private def doNotify(threadId: MsgThread.Id): Funit =
    colls.thread
      .findAndUpdateSimplified[Bdoc](
        $id(threadId) ++ $doc("notifyAt".$lte(nowInstant)),
        $set("notifyAt" -> nowInstant.plusSeconds(60))
      )
      .flatMapz { row =>
        val thread = BsonHandlers.threadHandler.read(row)
        val msg = thread.lastMsg
        val pending = row.string("notifyId")
        val deliver = (pending.nonEmpty && pending == msg.id && !msg.read && !msg.deleted && !thread.delBy(
          thread.other(msg.user)
        )).so:
          val notification =
            NotificationContent.PrivateMessage(msg.user, text = shorten(msg.text, 40), messageId = msg.id)
          val recipient = thread.other(msg.user)
          (organization.muted(recipient, msg.user.value).not >>& security.may.deliver(msg.user, recipient))
            .flatMapz(notifyApi.notifyOne(recipient, notification))
        deliver >> colls.thread.update
          .one($id(threadId) ++ $doc("notifyId" -> pending), $unset("notifyId", "notifyAt"))
          .flatMap: result =>
            (result.n == 0).so:
              pending.so: id =>
                colls.msg
                  .exists($id(id))
                  .flatMap(exists =>
                    (!exists).so(notifyApi.remove(thread.other(msg.user), $doc("content.messageId" -> id)))
                  )
      }
