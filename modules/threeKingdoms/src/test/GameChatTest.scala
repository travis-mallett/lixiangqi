package lila.threeKingdoms

import scala.concurrent.Await
import lila.core.user.KidMode

class GameChatTest extends munit.FunSuite:
  private given Executor = scala.concurrent.ExecutionContext.global
  private val users = Vector(UserId("wei"), UserId("wu"), UserId("shu"))
  private val start = java.time.Instant.ofEpochMilli(1000)
  private val game = KingdomGame(
    GameId("chatgame"),
    users.map(id => Seat(Some(id), None)),
    Position.initial,
    Position.initial,
    ClockState.start(ClockConfig(), 1000),
    start,
    start,
    assisted = true
  )
  private val duel = game.resign(users(1), 2000).toOption.get

  private def resolve(
      current: KingdomGame,
      viewer: Option[UserId],
      kid: KidMode = KidMode.No,
      children: Set[UserId] = Set.empty,
      lookup: Boolean = true
  ): Option[GameChat] =
    var reads = 0
    val result = GameChat.room(current, viewer, kid): ids =>
      reads += 1
      assertEquals(ids, current.userIds)
      fuccess(ids.toSet.intersect(children))
    val room = Await.result(result, 5.seconds)
    assertEquals(reads, if lookup then 1 else 0)
    room

  test("elimination leaves every seat in the same player room, including at game end"):
    assert(!duel.position.finished)
    assert(!duel.position.active.contains(Kingdom.Wu))
    val finished = duel.resign(users.head, 3000).toOption.get
    assert(finished.position.finished)
    for
      current <- List(game, duel, finished)
      user <- users
    do
      val room = resolve(current, Some(user)).get
      assertEquals(room.id, ChatId("3k:chatgame:p"))
      assertEquals(room.name, "player")

  test("a seated child suppresses the player room for every seat even after elimination"):
    for current <- List(game, duel); child <- users; viewer <- users do
      assertEquals(resolve(current, Some(viewer), children = Set(child)), None)

  test("the spectator room stays separate for unseated adults and anonymous readers"):
    for viewer <- List(None, Some(UserId("observer"))) do
      val room = resolve(duel, viewer, children = Set(users.head), lookup = false).get
      assertEquals(room.id, ChatId("3k:chatgame:w"))
      assertEquals(room.name, "spectator")

  test("kid mode bars both rooms before any participant lookup"):
    for viewer <- List(Some(users.head), Some(UserId("observer")), None) do
      assertEquals(resolve(game, viewer, kid = KidMode.Yes, lookup = false), None)

  test("handing off a computer seat does not change the former host's chat room"):
    val mixed = game.copy(seats = game.seats.updated(Kingdom.Shu.ordinal, Seat(None, Some(3))))
    val after = mixed.resign(users.head, 2000).toOption.get
    assertEquals(mixed.botHost, Some(users.head))
    assertEquals(after.botHost, Some(users(1)))
    for current <- List(mixed, after); viewer <- mixed.userIds do
      assert(resolve(current, Some(viewer)).exists(_.player))
      assertEquals(resolve(current, Some(viewer), children = Set(users.head)), None)
