package lila.round

import chess.{ Black, ByColor, Rated, Status, White }
import lila.core.game.{ Player, Source }
import lila.core.id.TourId
import lila.round.ui.ReplayIndex
import lila.xiangqi.{ Xiangqi, XiangqiRules }

class ReplayIndexTest extends munit.FunSuite:
  private val eventId = TourId("TestDone")
  private val played = (1 to 22).foldLeft(Xiangqi.Game.initial): (before, ply) =>
    val moves = before.state.legalMoves
    val move = XiangqiRules.move(before, moves(ply % moves.size)).fold(fail(_), identity)
    before.applyMove(move).fold(fail(_), identity)

  private val game =
    val arena = lila.core.game
      .newGame(
        xiangqi = played,
        players = ByColor(
          Player(GamePlayerId("red1"), White, aiLevel = None, userId = Some(UserId("redplayer"))),
          Player(GamePlayerId("blk1"), Black, aiLevel = None, userId = Some(UserId("blackplayer")))
        ),
        rated = Rated.No,
        source = Source.Arena,
        pgnImport = None
      )
      .withId(GameId("TestGame"))
    arena.copy(status = Status.Resign, metadata = arena.metadata.copy(tournamentId = Some(eventId)))

  test("a finished casual arena game can qualify for public schedule verification"):
    assertEquals(ReplayIndex.event(game), Some(eventId))
    assertEquals(ReplayIndex.event(game.copy(metadata = game.metadata.copy(tournamentId = None))), None)

  test("live, short, assisted, cheated and anonymous games cannot qualify"):
    for status <- List(Status.Started, Status.Aborted, Status.Cheat) do
      assertEquals(ReplayIndex.event(game.copy(status = status)), None)
    assertEquals(ReplayIndex.event(game.copy(xiangqi = Xiangqi.Game.initial)), None)
    assertEquals(ReplayIndex.event(game.copy(metadata = game.metadata.copy(assisted = true))), None)
    assertEquals(
      ReplayIndex.event(game.copy(metadata = game.metadata.copy(kidsBotProfile = Some("bot")))),
      None
    )
    val red = game.players.white
    def withRed(player: Player) = game.copy(players = ByColor(player, game.players.black))
    assertEquals(ReplayIndex.event(withRed(red.copy(userId = None))), None)
    assertEquals(ReplayIndex.event(withRed(red.copy(userId = game.players.black.userId))), None)
    assertEquals(ReplayIndex.event(withRed(red.copy(aiLevel = Some(3)))), None)

  test("only public spectator URLs can show an indexable score"):
    val id = game.id
    for suffix <- List("", "/white", "/black") do assert(ReplayIndex.publicPath(id, s"/${id.value}$suffix"))
    for path <- List(s"/${id.value}red1", s"/embed/${id.value}", s"/analysis/${id.value}/white", "/different")
    do assert(!ReplayIndex.publicPath(id, path))
