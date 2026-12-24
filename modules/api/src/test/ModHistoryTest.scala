package lila.api

import java.time.YearMonth
import scala.concurrent.{ ExecutionContext, Promise }
import lila.mod.Gamify

class ModHistoryTest extends munit.FunSuite:
  private given Executor = ExecutionContext.parasitic

  test("history waits for each month to finish before starting the next one across a year boundary"):
    val november = YearMonth.of(2025, 11)
    val december = november.plusMonths(1)
    val january = december.plusMonths(1)
    val pending = Promise[Unit]()
    var started = List.empty[YearMonth]
    val done = Gamify.foreachMissingMonth(november, january): month =>
      started = started :+ month
      if month == december then pending.future else funit
    assertEquals(started, List(december))
    pending.success(())
    done.map: _ =>
      assertEquals(started, List(december, january))

  test("no work when history is current"):
    val last = YearMonth.of(2026, 1)
    Gamify.foreachMissingMonth(last, last)(_ => fail("recomputed an existing month"))
