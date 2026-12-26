package lila.lobby

import scala.util.{ Failure, Success }

import lila.core.pool.Blocking
import lila.core.socket.Sri

class LobbyMembershipTest extends munit.FunSuite:
  import LobbySocket.*

  private given Executor = scala.concurrent.ExecutionContext.parasitic
  private val sri = Sri("web_12-xy9Ab")
  private val alice = LobbyUser(
    UserId("alice"),
    UserName("Alice"),
    false,
    false,
    lila.rating.XiangqiRank.initialSnapshot,
    Blocking(Set.empty)
  )
  private val bob = alice.copy(id = UserId("bob"), username = UserName("Bob"))

  private class Lobby:
    val members = new Members
    val lookups = collection.mutable.ArrayBuffer.empty[Lookup]
    def connect(owner: Option[UserId]) =
      val reply = Promise[Option[Member]]()
      members.getOrConnect(sri, owner, reply)(lookup => lookups += lookup)
      reply.future

  test("HTTP offer paths accept only IDs that the socket can own"):
    import lila.ui.LilaRouter.given
    val binder = summon[play.api.mvc.PathBindable[Sri]]
    assertEquals(binder.bind("sri", sri.value), Right(sri))
    assertEquals(binder.unbind("sri", sri), sri.value)
    for value <- List("short", "a" * 25, "unsafe name", "unsafe,name", "unsafe:name", "unsafe\nname") do
      assert(binder.bind("sri", value).isLeft)

  test("private redirects respect the current owner even during account loading"):
    val lobby = new Lobby
    assert(!lobby.members.canRedirect(Sri("user:alice"), Some(alice.id)))
    assert(lobby.members.canRedirect(sri, None))
    lobby.connect(None)
    assert(!lobby.members.canRedirect(sri, Some(alice.id)))
    lobby.connect(Some(alice.id))
    assert(lobby.members.canRedirect(sri, Some(alice.id)))
    assert(!lobby.members.canRedirect(sri, None))
    assert(!lobby.members.canRedirect(sri, Some(bob.id)))
    lobby.members.complete(lobby.lookups.head, Success(Some(alice)))
    assert(lobby.members.canRedirect(sri, Some(alice.id)))
    assert(!lobby.members.canRedirect(sri, None))
    assert(!lobby.members.canRedirect(sri, Some(bob.id)))

  test("an account replaces a cached guest only after a matching lookup"):
    val lobby = new Lobby
    val guest = lobby.connect(None)
    assertEquals(guest.value, Some(Success(Some(Member(sri, None)))))
    val first = lobby.connect(Some(alice.id))
    val overlap = lobby.connect(Some(alice.id))
    assertEquals(lobby.lookups.size, 1)
    assertEquals(lobby.members.active.getIfPresent(sri.value), None)
    assertEquals(lobby.connect(None).value, Some(Success(None)))
    assertEquals(lobby.connect(Some(bob.id)).value, Some(Success(None)))
    lobby.members.complete(lobby.lookups.head, Success(Some(alice)))
    val member = Member(sri, Some(alice))
    assertEquals(first.value, Some(Success(Some(member))))
    assertEquals(lobby.members.active.getIfPresent(sri.value), Some(member))
    assertEquals(lobby.connect(None).value, Some(Success(None)))
    assertEquals(lobby.connect(Some(bob.id)).value, Some(Success(None)))
    assertEquals(lobby.connect(Some(alice.id)).value, first.value)
    overlap.map(result => assertEquals(result, Some(member)))

  test("a late lookup cannot resurrect a member or replace a newer connection"):
    for all <- List(false, true) do
      val lobby = new Lobby
      val stale = lobby.connect(Some(alice.id))
      if all then lobby.members.clear() else lobby.members.leave(sri)
      val current = lobby.connect(Some(bob.id))
      lobby.members.complete(lobby.lookups.head, Success(Some(alice)))
      assertEquals(stale.value, Some(Success(None)))
      assertEquals(current.value, None)
      lobby.members.complete(lobby.lookups.last, Success(Some(bob)))
      assertEquals(current.value, Some(Success(Some(Member(sri, Some(bob))))))

  test("missing, mismatched or failed account reads never create a guest or block a retry"):
    val lobby = new Lobby
    for result <- List(Success(None), Success(Some(bob)), Failure(new Exception("lookup failed"))) do
      val attempt = lobby.connect(Some(alice.id))
      lobby.members.complete(lobby.lookups.last, result)
      assert(attempt.value.exists(_.toOption.flatten.isEmpty))
      assertEquals(lobby.members.active.getIfPresent(sri.value), None)
    val retry = lobby.connect(Some(alice.id))
    lobby.members.complete(lobby.lookups.last, Success(Some(alice)))
    assertEquals(retry.value, Some(Success(Some(Member(sri, Some(alice))))))
