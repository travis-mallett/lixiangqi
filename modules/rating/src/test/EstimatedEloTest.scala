package lila.rating

import lila.core.variantStats.Estimate

class EstimatedEloTest extends munit.FunSuite:
  test("a first result is symmetric and reduces uncertainty"):
    val result = EstimatedElo.update(Vector.fill(2)(Estimate()), Vector(1d, 2d))
    assert(result(0).mean > 1500)
    assertEqualsDouble(result.map(_.mean).sum, 3000d, 1e-9)
    assert(result.forall(p => p.deviation < 350 && p.games == 1))

  test("draws and tied placements are symmetric, independent of seat order"):
    val priors = Vector(Estimate(1700), Estimate(1500), Estimate(1200))
    val places = Vector(1.5d, 1.5d, 3d)
    val result = EstimatedElo.update(priors, places)
    assertEquals(EstimatedElo.update(priors.reverse, places.reverse), result.reverse)
    val draw = EstimatedElo.update(Vector.fill(3)(Estimate()), Vector.fill(3)(2d))
    assert(draw.forall(_.mean == 1500d))
    assert(draw.forall(_.games == 1))

  test("repeated results stay finite and allow a later upset to change the estimate"):
    val established = (1 to 10000).foldLeft(Vector.fill(2)(Estimate())): (p, _) =>
      EstimatedElo.update(p, Vector(1d, 2d))
    assert(established.forall(p => p.mean.isFinite && p.deviation >= EstimatedElo.minimumDeviation))
    val upset = EstimatedElo.update(established, Vector(2d, 1d))
    assert(upset(0).mean < established(0).mean)
    assert(upset(1).mean > established(1).mean)
