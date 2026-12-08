package lila.round

import chess.Ply
import lila.core.id.GameFullId
import lila.xiangqi.Xiangqi

class ForecastNotebookTest extends munit.FunSuite:
  private def step(ply: Int, uci: String) = Forecast.Step(Ply(ply), uci, uci, "", None)
  private def uci(value: String) = Xiangqi.Uci.from(value).toOption
  private val own = step(1, "b3e3")
  private val opponent = step(2, "b8e8")
  private val reply = step(3, "b1c3")
  private val plan =
    Forecast(GameFullId("abcdefgh1234"), List(List(own, opponent, reply)), java.time.Instant.EPOCH)

  test("saving on one's turn retains the manual first move without executing it"):
    assertEquals(plan.remaining(Ply(1), None).steps, plan.steps)

  test("a matching manual move leaves the conditional opponent and response pair"):
    assertEquals(plan.remaining(Ply(2), uci("b3e3")).steps, List(List(opponent, reply)))

  test("a different manual move, skipped position, or takeback invalidates the plan"):
    assertEquals(plan.remaining(Ply(2), uci("h3e3")).steps, Nil)
    assertEquals(plan.remaining(Ply(4), uci("b1c3")).steps, Nil)
    assertEquals(plan.remaining(Ply(0), None).steps, Nil)

  test("an existing opponent-first plan remains intact"):
    val pending = plan.copy(steps = List(List(opponent, reply)))
    assertEquals(pending.remaining(Ply(2), uci("b3e3")).steps, pending.steps)

  test("a different hypothetical reveal invalidates the remaining line"):
    assertEquals(plan.remaining(Ply(2), uci("b3e3"), Some("alternate reveal")).steps, Nil)

  test("forecast limits reject entire invalid submissions and versions increase"):
    val line = List(own.copy(fen = "position"))
    assert(Forecast.valid(List.fill(30)(line), Ply(0)))
    assert(!Forecast.valid(List.fill(31)(line), Ply(0)))
    assert(!Forecast.valid(List(line ++ line), Ply(0)))
    assert(!Forecast.valid(List(Nil), Ply(0)))
    val version = System.currentTimeMillis() + 10000
    assert(Forecast.nextDate(version).toEpochMilli > version)
