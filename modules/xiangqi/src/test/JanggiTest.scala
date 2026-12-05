package lila.xiangqi

import Xiangqi.*

class JanggiTest extends munit.FunSuite:
  val fen = JanggiRules.startFen
  def replay(moves: String*) = XiangqiRules.game(Position(fen, moves.toVector.map(Uci.unsafe))).toOption.get

  test("PyChess opening, legal sideways soldier and double pass result"):
    val root = replay()
    assertEquals(root.state.legalMoves.size, 32)
    assert(root.state.legalMoves.contains(Uci.unsafe("a4b4")))
    assert(!root.state.legalMoves.contains(Uci.unsafe("b3b10")))
    val game = replay("e2e2", "e9e9")
    assertEquals(game.state.gameResult, Result.BlackWin)
    assertEquals(game.wxf, Vector("K95-95", "K25-25"))
    assertEquals(game.state.termination, Some("janggi-points"))
    assert(!XiangqiRules.move(game, Uci.unsafe("a4b4")).isRight)
    assertEquals(XiangqiRules.move(replay("e2e2"), Uci.unsafe("e9e9")).toOption.get.state, game.state)

  test("both players choose all four formations independently, before the first move"):
    val start = replay().copy(janggiSetup = Some(Side.Black))
    assert(JanggiRules.formation(start, Side.Red, 0).isLeft)
    assert(XiangqiRules.move(start, Uci.unsafe("e2e2")).isLeft)
    val fens = for
      han <- 0 to 3
      cho <- 0 to 3
    yield
      val first = JanggiRules.formation(start, Side.Black, han).toOption.get
      val ready = JanggiRules.formation(first, Side.Red, cho).toOption.get
      assertEquals(ready.janggiSetup, None)
      assertEquals(ready.state.ply, 0)
      assertEquals(ready.state.turn, Side.Red)
      assertEquals(ready.initialFen, ready.state.fen)
      ready.initialFen
    assertEquals(fens.toSet.size, 16)
    assertEquals(fens.head, fen)

  test("bikjang allows acceptance on the general's square and restricts continuations"):
    val position = "3a1a3/4k4/9/9/9/9/P8/9/4K4/3A1A3 w janggi - 0 1"
    val game = XiangqiRules.game(Position(position)).toOption.get
    assert(game.state.legalMoves.contains(Uci.unsafe("e2e2")))
    assert(!game.state.legalMoves.contains(Uci.unsafe("a4b4")))
    assert(XiangqiRules.move(game, Uci.unsafe("e2e2")).toOption.get.state.ended)
