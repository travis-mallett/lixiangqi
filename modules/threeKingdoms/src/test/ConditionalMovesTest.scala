package lila.threeKingdoms

class ConditionalMovesTest extends munit.FunSuite:
  import ConditionalMoves.*
  val recorded = List(Step("shu:0:0>shu:0:1", "red"))
  val wu = Step("wu:0:0>wu:0:1", "green")
  val wei = Step("wei:0:0>wei:0:1", "black")
  val reply = Step("shu:1:0>shu:2:2", "red")
  val plan = Plan(recorded, List(List(wu, wei, reply)))

  test("matches both opponents and keeps only the unplayed reply"):
    assertEquals(remaining(plan, recorded :+ wu), List(List(wei, reply)))
    assertEquals(remaining(plan, recorded ++ List(wu, wei)), List(List(reply)))
    assertEquals(remaining(plan, recorded ++ List(wu, wei, reply)), Nil)

  test("a different actor, deviation or takeback invalidates a plan"):
    assertEquals(remaining(plan, recorded :+ wu.copy(actor = "black")), Nil)
    assertEquals(remaining(plan, recorded :+ wei), Nil)
    assertEquals(remaining(plan, Nil), Nil)

  test("independent branches remain conditional until the opponent chooses"):
    val other = wu.copy(action = "wu:1:0>wu:2:2")
    val forks = plan.copy(lines = plan.lines :+ List(other, wei, reply))
    assertEquals(remaining(forks, recorded :+ other), List(List(wei, reply)))
