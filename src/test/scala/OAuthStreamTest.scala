package lila.oauth

import scala.concurrent.{ Await, Promise }
import org.apache.pekko.actor.ActorSystem
import org.apache.pekko.stream.Materializer
import org.apache.pekko.stream.scaladsl.{ Sink, Source }

import lila.core.misc.oauth.AccessTokenId

class OAuthStreamTest extends munit.FunSuite:
  test("per-request signatures do not change the token identity"):
    import scalalib.net.Bearer
    val plain = Bearer("fixture")
    val id = AccessToken.idFrom(plain)
    assertEquals(AccessToken.idFromPresented(plain), id)
    assertEquals(AccessToken.idFromPresented(Bearer("fixture:first")), id)
    assertEquals(AccessToken.idFromPresented(Bearer("fixture:second")), id)
    assertNotEquals(AccessToken.idFromPresented(Bearer("other:first")), id)

  test("Play replicas accept token digest invalidations on the shared site channel"):
    import lila.core.socket.protocol.{ In, RawMsg }
    val read = lila.socket.RemoteSocket.Protocol.In.baseReader
    val digest = "bc" * 32
    assertEquals(read(new RawMsg("oauth/revoke", digest)), Some(In.OAuthRevoke(AccessTokenId(digest))))
    assertEquals(read(new RawMsg("oauth/revoke", "invalid")), None)

  test("Play replicas accept individual and all-except web session invalidations"):
    import lila.core.security.WebSessionEviction
    import lila.core.socket.protocol.{ In, RawMsg }
    val read = lila.socket.RemoteSocket.Protocol.In.baseReader
    val digest = "ab" * 32
    val owner = UserId("fixture")
    assertEquals(
      read(new RawMsg("session/evict", digest)),
      Some(In.WebSessionEvict(WebSessionEviction.Session(digest)))
    )
    assertEquals(
      read(new RawMsg("session/evict-owner", s"$owner $digest")),
      Some(In.WebSessionEvict(WebSessionEviction.Owner(owner, Some(digest))))
    )
    assertEquals(
      read(new RawMsg("session/evict-owner", s"$owner -")),
      Some(In.WebSessionEvict(WebSessionEviction.Owner(owner, None)))
    )
    assertEquals(read(new RawMsg("session/evict", "invalid")), None)
    assertEquals(read(new RawMsg("session/evict-owner", s"$owner invalid")), None)

  test("a canceled credential retires its open stream and cannot expose a frame while lookup is pending"):
    given system: ActorSystem = ActorSystem("oauth-stream-test")
    given Executor = system.dispatcher
    given Materializer = Materializer(system)
    val id = AccessTokenId("stream-test")
    val valid = AccessToken.ForAuth(UserId("fixture"), TokenScopes(Nil), id, None, None)
    val started = Promise[Unit]()
    val lookup = Promise[Option[AccessToken.ForAuth]]()
    val raced = OAuthStream
      .protect(
        id,
        Source.single(1),
        () =>
          started.trySuccess(()); lookup.future
      )
      .runWith(Sink.seq)
    try
      Await.result(started.future, 5.seconds)
      OAuthStream.retire(id)
      lookup.success(Some(valid))
      assertEquals(Await.result(raced, 5.seconds).toList, Nil)
      val active = OAuthStream
        .protect(id, Source.single(1).concat(Source.maybe[Int]), () => fuccess(Some(valid)))
        .runWith(Sink.queue())
      assertEquals(Await.result(active.pull(), 5.seconds), Some(1))
      OAuthStream.retire(id)
      assertEquals(Await.result(active.pull(), 5.seconds), None)
      val expired = valid.copy(expires = Some(nowInstant.minusSeconds(1)))
      assertEquals(
        Await
          .result(
            OAuthStream.protect(id, Source.single(1), () => fuccess(Some(expired))).runWith(Sink.seq),
            5.seconds
          )
          .toList,
        Nil
      )
    finally Await.result(system.terminate(), 10.seconds)
