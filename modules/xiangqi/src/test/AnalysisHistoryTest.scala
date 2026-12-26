package lila.xiangqi

import Xiangqi.*
import lila.xiangqi.adjudication.Ruleset

class AnalysisHistoryTest extends munit.FunSuite:
  private val cycle = Vector("b1c3", "b10c8", "c3b1", "c8b10").map(Uci.unsafe)
  private val moves = Vector.fill(150)(cycle).flatten
  private val reveals = Vector.fill(600)(Option.empty[String])
  private val full = Position(moves = moves, ruleset = Ruleset.Unrestricted, reveals = reveals)

  test("all public entry points accept the full 600-ply interactive history"):
    val game = XiangqiRules.game(full).fold(fail(_), identity)
    assertEquals(game.moves.length, 600)
    assertEquals(XiangqiRules.position(full), Right(game.state))
    assertEquals(XiangqiRules.move(full, cycle.head), XiangqiRules.move(game, cycle.head))
    assert(XiangqiRules.variation(VariationCommand(moves = moves, variation = cycle)).isRight)

  test("check both history lengths before reading a board, selecting a variant or applying any moves"):
    val error = Left("History exceeds 600 plies")
    def rejected(input: Position) =
      assertEquals(XiangqiRules.game(input), error)
      assertEquals(XiangqiRules.position(input), error)
      assertEquals(XiangqiRules.move(input, cycle.head), error)
      assertEquals(XiangqiEvaluation.game(input), error)
    rejected(full.copy(moves = moves :+ cycle.head))
    rejected(full.copy(reveals = reveals :+ None))
    // Invalid roots and illegal first moves would produce different errors if replay started.
    for rules <- List(Ruleset.Unrestricted, Ruleset.Tiantian, Ruleset.Janggi) do
      rejected(Position("invalid", moves :+ cycle.head, rules))
      rejected(Position("invalid", ruleset = rules, reveals = reveals :+ None))
      rejected(Position(moves = Vector.fill(601)(Uci.unsafe("a1a10")), ruleset = rules))
    assertEquals(
      XiangqiRules.variation(VariationCommand(moves = moves :+ cycle.head, variation = cycle)),
      error
    )

  test("a catalog record has its own upper bound"):
    val excessive = Vector.fill(4097)(cycle.head)
    assertEquals(XiangqiRules.catalogGame("invalid", excessive), Left("History exceeds 4096 plies"))
