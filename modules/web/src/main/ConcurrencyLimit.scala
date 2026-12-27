package lila.web

import java.time.Duration
import scala.util.control.NonFatal
import com.github.benmanes.caffeine.cache.{ Caffeine, Expiry, Ticker }
import org.apache.pekko.stream.scaladsl.*
import play.api.libs.json.Json
import play.api.mvc.{ RequestHeader, Result }
import play.api.mvc.Results.TooManyRequests
import lila.common.HTTPRequest
import lila.core.net.IpAddress

/** Only allow X streams at a time per key. */
final class ConcurrencyLimit[K](
    key: String,
    ttl: FiniteDuration,
    maxConcurrency: Int = 1,
    limitedDefault: Int => Result = ConcurrencyLimit.limitedDefault,
    toString: K => String = (k: K) => k.toString
)(using Executor):

  private val storage = ConcurrencyLimit.Storage(ttl, maxConcurrency, toString)
  private val monitor = lila.mon.security.concurrencyLimit(key)

  private def reserve(k: K, cap: Int)(using req: RequestHeader): Option[ConcurrencyLimit.Permit] =
    val permit = storage.acquire(k, cap)
    if permit.isEmpty then
      // Some route paths contain guest seat credentials. The limiter name identifies the operation.
      lila.memo.RateLimit.logger.info(s"concurrency $key $k ${req.method} ${HTTPRequest.userAgent(req)}")
      monitor.increment()
    permit

  def apply[T](k: K, cap: Int = maxConcurrency)(
      makeSource: => Source[T, ?]
  )(makeResult: Source[T, ?] => Result)(using req: RequestHeader): Result =
    reserve(k, cap).fold(limitedDefault(cap.min(maxConcurrency)))(_.run(makeSource)(makeResult))

object ConcurrencyLimit:

  opaque type AuthOrIp = String
  object AuthOrIp:
    def apply(userId: Option[UserId], ip: => IpAddress): AuthOrIp =
      userId.fold(s"ip:$ip")(id => s"u:$id")

  private[web] final class Permit(val activate: () => Boolean, val release: () => Unit):

    def run[T](makeSource: => Source[T, ?])(makeResult: Source[T, ?] => Result)(using Executor): Result =
      try
        makeResult(makeSource.watchTermination(): (mat, done) =>
          if !activate() then
            release()
            throw IllegalStateException("Expired stream reservation")
          done.onComplete(_ => release())
          mat)
      catch
        case NonFatal(e) =>
          release()
          throw e

  private[web] final class Storage[K](
      ttl: FiniteDuration,
      maxConcurrency: Int,
      toString: K => String,
      ticker: Ticker = Ticker.systemTicker()
  ):
    // A reserved response can go unmaterialized. Give it a deadline, but retain an active
    // stream until completion. Unique permits keep late releases from affecting new arrivals.
    private type Slots = Map[Object, Long]
    private val active = Long.MaxValue
    private val entries = Caffeine
      .newBuilder()
      .ticker(ticker)
      .expireAfter(Expiry.writing[String, Slots] { (_, slots) =>
        val latest = slots.valuesIterator.max
        Duration.ofNanos(if latest == active then Long.MaxValue else (latest - ticker.read()).max(0L))
      })
      .build[String, Slots]()
      .asMap()

    def acquire(k: K, cap: Int = maxConcurrency): Option[Permit] =
      require(cap > 0)
      val limit = cap.min(maxConcurrency)
      val key = toString(k)
      val id = new Object
      val slots = entries.compute(
        key,
        (_, previous) =>
          val now = ticker.read()
          val live = Option(previous).getOrElse(Map.empty).filter((_, end) => end == active || end > now)
          if live.size < limit then live.updated(id, now + ttl.toNanos) else live
      )
      Option.when(slots.contains(id)):
        Permit(
          () =>
            Option(
              entries.computeIfPresent(
                key,
                (_, current) =>
                  if current.get(id).exists(deadline => deadline == active || deadline > ticker.read()) then
                    current.updated(id, active)
                  else current
              )
            ).exists(_.get(id).contains(active)),
          () =>
            entries.computeIfPresent(
              key,
              (_, current) =>
                val next = current - id
                if next.isEmpty then null else next
            )
        )

  def limitedDefault(max: Int) =
    TooManyRequests(Json.obj("error" -> s"Please only run $max request(s) at a time"))

/** Only allow X futures at a time per key. */
final class FutureConcurrencyLimit[K](
    key: String,
    ttl: FiniteDuration,
    maxConcurrency: Int = 1,
    toString: K => String = (k: K) => k.toString
)(using Executor):

  private val storage = ConcurrencyLimit.Storage(ttl, maxConcurrency, toString)
  private lazy val monitor = lila.mon.security.concurrencyLimit(key)

  def apply[A](k: K, limited: => Fu[A])(op: => Fu[A]): Fu[A] =
    storage.acquire(k) match
      case None =>
        monitor.increment()
        limited
      case Some(permit) =>
        try op.addEffectAnyway(permit.release())
        catch
          case NonFatal(e) =>
            permit.release()
            throw e
