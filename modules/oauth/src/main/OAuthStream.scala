package lila.oauth

import org.apache.pekko.stream.KillSwitches
import org.apache.pekko.stream.scaladsl.Source

import lila.common.Bus
import lila.core.misc.oauth.{ AccessTokenId, TokenInvalidated }

private[oauth] object OAuthStream:
  private def channel(id: AccessTokenId) = s"oauthStream:${id.value}"

  def retire(id: AccessTokenId): Unit = Bus.publishDyn(TokenInvalidated(id), channel(id))

  def protect[T](
      id: AccessTokenId,
      source: Source[T, ?],
      read: () => Fu[Option[AccessToken.ForAuth]],
      recheck: FiniteDuration = 5.minutes
  )(using Executor): Source[T, ?] =
    Source.lazySource: () =>
      val stop = KillSwitches.shared("authenticated-stream")
      val tokenChannel = channel(id)
      val revoked = Bus.subscribeFunDyn(tokenChannel):
        case TokenInvalidated(`id`) => stop.shutdown()
      def valid(token: AccessToken.ForAuth) = AccessToken.activeAt(token.expires, nowInstant)
      val authorized = Source.futureSource:
        read().map:
          case Some(token) if valid(token) =>
            // A periodic primary read covers missed Redis notifications and database maintenance.
            // Normal frames never wait for a database read.
            val checks = Source
              .tick(recheck, recheck, ())
              .mapAsync(1)(_ => read())
              .takeWhile(_.exists(valid))
              .mapConcat(_ => List.empty[T])
            source.takeWhile(_ => valid(token)).merge(checks, eagerComplete = true)
          case _ => Source.empty[T]
      authorized
        .via(stop.flow)
        .watchTermination(): (_, done) =>
          done.onComplete(_ => Bus.unsubscribeDyn(revoked, List(tokenChannel)))
