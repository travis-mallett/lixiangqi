package lila.xiangqi

import munit.FunSuite
import Xiangqi.*
import adjudication.Ruleset

class JungleTest extends FunSuite:
  private def game(fen: String = JungleRules.startFen) =
    GameVariant.Jungle.initialGame(Some(fen), Ruleset.Jungle).fold(fail(_), identity)

  private def play(g: Game, move: String): Game =
    XiangqiRules.move(g, Uci.unsafe(move)).flatMap(g.applyMove).fold(fail(_), identity)

  private def diagram(red: String, black: String, turn: String = "w", quiet: Int = 0): Game =
    val squares = Array.fill(63)('.')
    for (tokens, lower) <- Seq(red -> false, black -> true); piece <- tokens.split(" ").filter(_.nonEmpty) do
      squares((piece(2) - '1') * 7 + piece(1) - 'a') =
        if lower then piece.head.toLower else piece.head.toUpper
    val rows = squares
      .grouped(7)
      .toList
      .reverse
      .map(row => "\\.+".r.replaceAllIn(row.mkString, m => m.matched.size.toString))
    game(s"${rows.mkString("/")} $turn jungle - $quiet 1")

  private def moves(g: Game) = g.state.legalMoves.map(_.value).toSet

  test("initial position, native identity and JungleFish perft"):
    def perft(g: Game, depth: Int): Int =
      if depth == 1 then moves(g).size else moves(g).toVector.map(m => perft(play(g, m), depth - 1)).sum
    val g = game()
    assertEquals(g.state.fen, JungleRules.startFen)
    assertEquals(g.variant, GameVariant.Jungle)
    assertEquals((1 to 3).map(perft(g, _)).toList, List(24, 576, 12240))
    assert(!g.state.check)
    assert(VariantPolicy.isCatalogue(g.variant))
    assert(!VariantPolicy.hasRanks(g.variant))
    assert(!GameVariant.Xiangqi.validDuelPosition(true, Some(g.state.fen)))

  test("leaps traverse the entire river and either rat can block"):
    assert(moves(diagram("La4 Tg3", "Ea8")).contains("a4d4"))
    assert(!moves(diagram("La4 Rb4", "Ea8")).contains("a4d4"))
    assert(!moves(diagram("La4", "Rc4 Ea8")).contains("a4d4"))
    assert(moves(diagram("Tc3", "Ea8")).contains("c3c7"))
    assert(!moves(diagram("Tc3", "Rc6 Ea8")).contains("c3c7"))

  test("bank and rank exceptions and trap ownership"):
    assert(moves(diagram("Ra3", "Ea4")).contains("a3a4"))
    assert(!moves(diagram("Ea3", "Ra4")).contains("a3a4"))
    assert(!moves(diagram("Ra4", "Rb4")).contains("a4b4"))
    assert(!moves(diagram("Rb4", "Ra4")).contains("b4a4"))
    assert(moves(diagram("Rb4", "Rc4")).contains("b4c4"))
    assert(moves(diagram("Ec2", "Rc1")).contains("c2c1"))
    assert(!moves(diagram("Ed8", "Cd7")).contains("d8d7"))
    assert(!moves(diagram("Cc1", "Ra7")).contains("c1d1"))
    assert(moves(diagram("Wa3", "Da4")).contains("a3a4"))

  test("den, elimination, immobilization and winning precedence at the quiet limit"):
    val den = play(diagram("Cd8", "Ra7", quiet = 99), "d8d9")
    assertEquals(den.state.termination, Some("den-occupied"))
    assertEquals(den.state.gameResult, Result.RedWin)
    assert(!den.state.mate)
    val last = play(diagram("Ra3", "Ea4"), "a3a4")
    assertEquals(last.state.termination, Some("elimination"))
    assertEquals(game(last.state.fen).state.gameResult, Result.RedWin)
    assertEquals(diagram("Wa2 Cb1", "Da1", turn = "b").state.termination, None)
    assertEquals(diagram("Wa2 Tb1", "Da1", turn = "b").state.termination, Some("immobilization"))
    assertEquals(
      play(diagram("Ra3", "Ea7", quiet = 99), "a3a2").state.termination,
      Some("jungle-quiet-limit")
    )
    val loop = Vector("a3a2", "g7g8", "a2a3", "g8g7")
    assertEquals(
      (loop ++ loop).foldLeft(diagram("Ra3", "Eg7"))(play).state.termination,
      Some("threefold-repetition")
    )
