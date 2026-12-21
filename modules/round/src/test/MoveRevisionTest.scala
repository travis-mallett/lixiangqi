package lila.round

import lila.core.socket.protocol.RawMsg
import lila.game.{ BSONHandlers, GameDiff, Progress, Rewind }
import lila.game.GameExt.applyMove
import lila.xiangqi.{ Xiangqi, XiangqiRules }
import scalalib.model.Days

class MoveRevisionTest extends munit.FunSuite:
  private def initial = lila.core.game
    .newGame(
      xiangqi = Xiangqi.Game.initial,
      players = chess.ByColor(color => lila.game.Player.makeAnon(color)),
      rated = chess.Rated.No,
      source = lila.core.game.Source.Friend,
      daysPerTurn = Some(Days(2)),
      pgnImport = None
    )
    .start
    .sloppy

  private def play(game: Game, uci: String) =
    val move = XiangqiRules.move(game.xiangqi, Xiangqi.Uci.unsafe(uci)).fold(fail(_), identity)
    val next = game.xiangqi.applyMove(move).fold(fail(_), identity)
    game.applyMove(next, move, None).game

  test("a delayed legal move expires after a replacement and reply, even after a double takeback"):
    val start = initial
    val delayed = HumanPlay(start.player.id, Xiangqi.Uci.unsafe("a4a5"), start.moveRevision, false)
    val codec = BSONHandlers.gameHandler
    assert(!codec.write(start).contains("rewound"))
    assert(delayed.isCurrent(codec.readTry(codec.write(start)).get))
    assert(delayed.isCurrent(start.copy(movedAt = nowInstant)))
    val later = play(play(start, "c4c5"), "a7a6")
    assert(later.position.legalMoves.contains(delayed.uci))
    assert(!delayed.isCurrent(later))
    val once = Rewind(later).toOption.get.game
    val back = Rewind(once).toOption.get.game
    assertEquals(back.ply, start.ply)
    assertEquals(back.position.fen, start.position.fen)
    assertEquals(back.moveRevision, start.moveRevision + 4)
    assert(GameDiff(later, back)._1.exists(_._1 == "rewound"))
    val recovered = codec.readTry(codec.write(back)).get
    assert(!delayed.isCurrent(recovered))
    assert(HumanPlay(start.player.id, delayed.uci, back.moveRevision, false).isCurrent(recovered))

  test("flush a rollback before notifying clients even if it returns to the last stored board"):
    val start = initial
    val later = play(play(start, "c4c5"), "a7a6")
    val once = Rewind(later).toOption.get.game
    val back = Rewind(once).toOption.get.game
    assert(!GameProxy.shouldFlushProgress(Progress(start, later)))
    assert(GameProxy.shouldFlushProgress(Progress(later, once)))
    assert(GameProxy.shouldFlushProgress(Progress(later, back)))
    assert(GameDiff(start, back)._1.contains("rewound" -> reactivemongo.api.bson.BSONInteger(2)))

  test("gateway requires a revision and preserves variable coordinates and premove timing"):
    def read(payload: String) = RoundSocket.Protocol.In.reader(new RawMsg("r/move", s"abcdefghABCD $payload"))
    assertEquals(read("i10i9 + - 0 -"), None)
    assertEquals(read("a4a5 -1 - - - -"), None)
    for uci <- List("i10i9", "a1a1", "b3b10") do
      val request = read(s"$uci 42 + - 0 -").get.asInstanceOf[RoundSocket.Protocol.In.PlayerMove]
      assertEquals(request.revision, 42)
      assertEquals(request.uci.value, uci)
      assert(request.blur)
      assertEquals(request.lag.clientMoveTime, Some(chess.Centis(0)))
