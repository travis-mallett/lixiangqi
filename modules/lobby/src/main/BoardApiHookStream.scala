package lila.lobby

import org.apache.pekko.stream.scaladsl.*
import play.api.libs.json.*

import lila.common.Bus
import lila.core.socket.Sri
import org.apache.pekko.actor.Cancellable

final class BoardApiHookStream(
    lobby: LobbySyncActor,
    userApi: lila.core.user.UserApi
)(using scheduler: Scheduler)(using Executor):

  private val blueprint =
    Source.queue[Option[JsObject]](4, org.apache.pekko.stream.OverflowStrategy.dropHead)

  def apply(hook: Hook): Source[Option[JsObject], ?] = asHook(hook)

  private def asHook(hook: Hook): Source[Option[JsObject], ?] =

    val channels = List(s"hookRemove:${hook.id}", s"hookRemove:${hook.sri}")

    blueprint.mapMaterializedValue: queue =>
      val busHandler = scalalib.bus.Tellable:
        case RemoveHook(_) => queue.complete()

      Bus.subscribeDyn(busHandler, channels*)

      val keepAlive = periodicBlankLine(queue)

      queue
        .watchCompletion()
        .addEffectAnyway:
          keepAlive.cancel()
          Bus.unsubscribeDyn(busHandler, channels)
          lobby ! CancelHook(hook.sri, hook.userId)

      lobby ! SetupBus.AddHook(hook)

  private def periodicBlankLine(queue: SourceQueue[Option[JsObject]]): Cancellable =
    scheduler.scheduleWithFixedDelay(10.seconds, 10.seconds): () =>
      queue.offer(None)

  def cancel(sri: Sri, reqSri: Option[Sri]) =
    remove(sri)
    reqSri.filter(_ != sri).foreach(remove)

  private def remove(sri: Sri) = Bus.publishDyn(RemoveHook(sri.value), s"hookRemove:${sri}")

  def mustPlayAsColor(chosen: TriColor)(using me: Option[Me]): Fu[Option[Color]] =
    (chosen != TriColor.Random).so:
      me.map(_.userId).so(userApi.mustPlayAsColor).map(_.filter(_ != chosen.resolve()))
