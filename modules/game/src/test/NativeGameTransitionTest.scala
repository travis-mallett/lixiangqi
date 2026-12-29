package lila.game

import chess.{ Black, ByColor, Centis, Color, Ply, Rated, Status, White }
import scalalib.model.Days

import lila.core.game.{ GameDrawOffers, Source }
import lila.game.GameExt.{ applyMove, moveTimes }
import lila.xiangqi.{ Banqi, Xiangqi, XiangqiRules }

class NativeGameTransitionTest extends munit.FunSuite:
  private def start(position: Xiangqi.Game) = lila.core.game
    .newGame(
      xiangqi = position,
      players = ByColor(color => Player.makeAnon(color)),
      rated = Rated.No,
      source = Source.Friend,
      daysPerTurn = Some(Days(2)),
      pgnImport = None,
      variant = if position.initialFen == position.variant.startFen then chess.variant.Standard
      else chess.variant.FromPosition,
      startedAtPly = Ply(position.state.ply)
    )
    .withId(GameId("record01"))
    .start

  private def play(game: CoreGame, uci: String): Progress =
    val move = XiangqiRules.move(game.xiangqi, Xiangqi.Uci.unsafe(uci)).fold(fail(_), identity)
    val next = game.xiangqi.applyMove(move).fold(fail(_), identity)
    game.applyMove(next, move, None)

  test(
    "a takeback trims the abandoned move, timing, adjudication and offers before a different continuation"
  ):
    val initial = start(Xiangqi.Game.initial)
    assert(Rewind(initial).isLeft)
    val prefix = List("b1c3", "b10c8", "h1g3").foldLeft(initial)((g, move) => play(g, move).game)
    val times = Centis.from(Vector(50, 100, 200, 400))
    val original = play(prefix, "h10g8").game.copy(binaryMoveTimes = Some(BinaryFormat.moveTime.write(times)))
    val offered = original
      .updatePlayer(Black, _.copy(proposeTakebackAt = original.ply))
      .copy(metadata = original.metadata.copy(drawOffers = GameDrawOffers(Set(Ply(2)), Set(Ply(4)))))
    val back = Rewind(offered).toOption.get.game
    assertEquals(back.xiangqi, prefix.xiangqi)
    assertEquals(back.moveTimes, Some(times.init))
    // The displayed times are clipped to the current ply even if the last move survives on disk.
    assertEquals(back.binaryMoveTimes.map(_.toList), Some(BinaryFormat.moveTime.write(times.init).toList))
    assertEquals(back.drawOffers, GameDrawOffers(Set(Ply(2)), Set.empty))
    assert(!back.blackPlayer.isProposingTakeback)
    val (updates, removals) = GameDiff(offered, back)
    assert(updates.exists(_._1 == Game.BSONFields.moveTimes))
    assert(updates.exists(_._1 == Game.BSONFields.drawOffers))
    assert(removals.exists(_._1 == s"p1.${Player.BSONFields.proposeTakebackAt}"))

    val replacement = play(back, "a7a6").game
    val codec = BSONHandlers.gameHandler
    val restored = codec.read(codec.write(replacement))
    assertEquals(restored.xiangqi, play(prefix, "a7a6").game.xiangqi)
    assertEquals(restored.moveRevision, original.moveRevision + 2)
    assertEquals(restored.moveTimes.map(_.size), Some(4))
    assertEquals(restored.moveTimes.map(_.init), Some(times.init))
    assertEquals(restored.daysPerTurn, Some(Days(2)))
    assertEquals(play(restored, "a4a5").game.turnColor, Black)

  test("a saved Banqi flip cannot be taken back after seeing the piece"):
    val deal = Banqi.Deal.read(Banqi.inventory).fold(fail(_), identity)
    val initial = start(Banqi.initial(deal).fold(fail(_), identity))
    val flipped = play(initial, "a1a1").game
    val codec = BSONHandlers.gameHandler
    val restored = codec.read(codec.write(flipped))
    assertEquals(restored.position.reveal, Some("K"))
    assert(Rewind(restored).isLeft)

  private def finish(
      fen: String,
      uci: String,
      reason: String,
      status: Status,
      winner: Option[Color]
  ) =
    val initial = start(XiangqiRules.initialGame(Some(fen)).fold(fail(_), identity))
    assert(initial.playable)
    assert(initial.playableCorrespondenceClock.isDefined)
    val progress = play(initial, uci)
    val game = progress.game
    if reason == "stalemate" then assert(!game.position.check)
    assertEquals(game.status, status)
    assertEquals(game.winnerColor, winner)
    assertEquals(game.recordedResult, game.position.gameResult)
    assert(!game.playable)
    assertEquals(game.playableCorrespondenceClock, None)
    assert(!game.forecastable)
    val move = progress.events match
      case List(event: Event.Move) => event
      case _ => fail("Expected exactly one move event")
    assertEquals(move.clock, None)
    for data <- List(move.data, Event.EndData(game, None).data) do
      assertEquals((data \ "status" \ "name").as[String], status.name)
      assertEquals((data \ "winner").validateOpt[String].get, winner.map(_.name))
      assertEquals((data \ "termination").as[String], reason)

  test("stalemate is a win even when the last move does not give check"):
    finish("4k4/9/3R1R3/9/9/4P4/9/9/R8/3K5 w - - 0 1", "a2a9", "stalemate", Status.Mate, Some(White))

  test("a Jungle den win takes precedence over the quiet limit and reports the black winner"):
    finish("7/7/7/7/7/7/R6/3c3/7 b jungle - 99 51", "d2d1", "den-occupied", Status.VariantEnd, Some(Black))

  test("a quiet Jungle move at the limit ends both seats' correspondence clocks in a draw"):
    finish("7/7/e6/7/7/7/R6/7/7 w jungle - 99 51", "a3a2", "jungle-quiet-limit", Status.Draw, None)
