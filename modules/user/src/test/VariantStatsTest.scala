package lila.user

import lila.core.variantStats.{ Estimate, Participant, Result, Stats }
import lila.xiangqi.GameVariant

class VariantStatsTest extends munit.FunSuite:
  val alice = UserId("alice")
  val bob = UserId("bob")
  val carol = UserId("carol")
  val humans = Set(alice, bob, carol)
  def duel = Result(
    GameId("abcdefgh"),
    GameVariant.Manchu,
    java.time.Instant.EPOCH,
    Vector(Participant(Some(alice), false, None, 1d), Participant(Some(bob), false, None, 2d)),
    normalStart = true,
    assisted = false,
    integrityKnown = true,
    played = true,
    source = "friend"
  )

  test("all eligible human results count, with no public estimate before the first one"):
    assertEquals(Stats(alice, GameVariant.Manchu).estimate.displayed, None)
    val stats = VariantStatsApi.settle(duel, List(alice, bob), Map.empty, humans)
    assert(
      stats.forall(s =>
        s.human == 1 && s.total == 1 && s.estimate.games == 1 && s.estimate.displayed.nonEmpty
      )
    )
    assert(stats.head.estimate.mean > stats.last.estimate.mean)

  test("assistance, custom starts, no play, imports, bots and missing humans cannot affect estimates"):
    val excluded = List(
      duel.copy(assisted = true),
      duel.copy(normalStart = false),
      duel.copy(played = false),
      duel.copy(source = "import"),
      duel.copy(participants = duel.participants.updated(1, Participant(None, true, Some(3), 2d))),
      duel.copy(participants = duel.participants.updated(1, Participant(None, false, None, 2d)))
    )
    excluded.foreach: fact =>
      assert(!fact.eligible)
      assert(VariantStatsApi.settle(fact, List(alice), Map.empty, humans).forall(_.estimate == Estimate()))
    assert(
      VariantStatsApi.settle(duel, List(alice, bob), Map.empty, Set(alice)).forall(_.estimate.games == 0)
    )

  test("computer milestones require evidence and are independent of estimates"):
    val fact = duel.copy(participants = duel.participants.updated(1, Participant(None, true, Some(7), 2d)))
    val start = Stats(alice, GameVariant.Manchu)
    val win = fact.add(start, humans)
    assertEquals(win.computer, 1)
    assertEquals(win.bestBot, Some(7))
    assertEquals(win.estimate.displayed, None)
    assertEquals(fact.copy(assisted = true).add(start, humans).bestBot, None)
    assertEquals(fact.copy(integrityKnown = false).add(start, humans).bestBot, None)
    assertEquals(fact.copy(normalStart = false).add(start, humans).bestBot, None)

  test("three-seat mixed games have one category and bot victories use the lower level"):
    val bots = duel.copy(
      variant = GameVariant.ThreeKingdoms,
      participants = Vector(
        Participant(Some(alice), false, None, 1d),
        Participant(None, true, Some(5), 2d),
        Participant(None, true, Some(3), 3d)
      )
    )
    val start = Stats(alice, GameVariant.ThreeKingdoms)
    val win = bots.add(start, humans)
    assertEquals((win.human, win.computer, win.mixed, win.total), (0, 1, 0, 1))
    assertEquals(win.bestBot, Some(3))
    val mixed =
      bots.copy(participants = bots.participants.updated(1, Participant(Some(bob), false, None, 2d)))
    val result = mixed.add(start, humans)
    assertEquals((result.human, result.computer, result.mixed, result.total), (0, 0, 1, 1))
    assertEquals(result.bestBot, None)
    assert(!mixed.eligible)

  test("ledger identities cannot collide across game stores and round-trip all eligibility facts"):
    val other = duel.copy(
      variant = GameVariant.ThreeKingdoms,
      participants = duel.participants :+ Participant(Some(carol), false, None, 3d)
    )
    assertNotEquals(VariantStatsApi.resultKey(duel), VariantStatsApi.resultKey(other))
    assertEquals(VariantStatsApi.readResult(VariantStatsApi.writeResult(other)), other)
