package lila.notify

import scala.collection.mutable
import scala.util.control.NonFatal
import play.api.libs.json.JsObject

import lila.common.Bus
import lila.core.socket.{ IsOnline, SendTo }

// The database, preview lookup and socket can complete in different orders.
// Keep one identity per active recipient until the final page is queued.
private final class BellWrites(
    invalidate: UserId => Unit,
    online: IsOnline,
    load: UserId => Fu[JsObject]
)(using Executor):
  private final class Pending(val reading: Boolean):
    var count = 0
    var reconcile = false

  private val pending = mutable.Map.empty[UserId, Pending]

  private def begin(user: UserId, reading: Boolean): Pending =
    val current = pending.get(user)
    val state = current
      .filter(_.count > 0)
      .getOrElse:
        val next = new Pending(reading)
        // A superseded page may contain unread messages the browser has never
        // seen. An incremental update cannot reconstruct its starting count.
        next.reconcile = current.isDefined
        pending.update(user, next)
        next
    if state.reading != reading then state.reconcile = true
    state

  private def guarded[A](start: => Fu[A]): Fu[A] =
    try start
    catch case NonFatal(error) => Future.failed(error)

  private def publishPage(user: UserId, state: Pending): Unit =
    def finish(page: Option[JsObject]): Unit = synchronized:
      if pending.get(user).contains(state) then
        pending.remove(user)
        page.foreach(payload => Bus.pub(SendTo(user, payload)))
    if online.exec(user) then guarded(load(user)).onComplete(outcome => finish(outcome.toOption))
    else finish(None)

  def refresh(user: UserId): Unit =
    val ready = synchronized:
      invalidate(user)
      val state = begin(user, reading = true)
      state.reconcile = true
      Option.when(state.count == 0)(state)
    ready.foreach(publishPage(user, _))

  def insert(to: UserId)(write: => Funit): Funit =
    run(Set(to), reading = false, fullPage = true)(write)((_, _) => ())

  def apply[A](users: Set[UserId], reading: Boolean)(write: => Fu[A])(
      publish: (Set[UserId], A) => Unit
  ): Funit = run(users, reading, fullPage = false)(write)(publish)

  private def run[A](users: Set[UserId], reading: Boolean, fullPage: Boolean)(write: => Fu[A])(
      publish: (Set[UserId], A) => Unit
  ): Funit =
    // Bulk announcements can target many more users than a socket read batch.
    // Keep each critical section bounded. No database or preview work runs in it.
    users
      .grouped(256)
      .foreach: group =>
        synchronized:
          group.foreach: user =>
            val state = begin(user, reading)
            state.count += 1
            if fullPage then state.reconcile = true

    guarded(write).transform: outcome =>
      users
        .grouped(256)
        .foreach: group =>
          val pages = List.newBuilder[(UserId, Pending)]
          synchronized:
            val ordinary = group.filter: user =>
              val state = pending(user)
              state.count -= 1
              invalidate(user)
              if state.count == 0 then
                if state.reconcile then pages += ((user, state))
                else pending.remove(user)
              !state.reconcile
            if ordinary.nonEmpty then outcome.foreach(publish(ordinary, _))
          pages.result().foreach((user, state) => publishPage(user, state))
      outcome.map(_ => ())
