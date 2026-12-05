package lila.rating

import lila.core.variantStats.Estimate

/** Weng–Lin Bradley–Terry full-pair update (2011, algorithm 1), one simultaneous match update. Scale and
  * uncertainty floors are versioned LiXiangQi policy, not an empirical time-control conversion.
  */
object EstimatedElo:
  val version = 1
  val beta = 400d / math.log(10d) / math.sqrt(2d)
  val minimumDeviation = 60d
  val dynamics = 5d

  def update(priors: Vector[Estimate], places: Vector[Double]): Vector[Estimate] =
    require(priors.size == places.size && Set(2, 3).contains(priors.size))
    require(places.forall(p => p.isFinite && p >= 1d && p <= priors.size))
    val variances = priors.map(p => p.deviation * p.deviation + dynamics * dynamics)
    priors.indices.toVector.map: i =>
      val variance = variances(i)
      val contributions = priors.indices
        .filterNot(_ == i)
        .map: j =>
          val c = math.sqrt(variance + variances(j) + 2d * beta * beta)
          val expected = 1d / (1d + math.exp((priors(j).mean - priors(i).mean) / c))
          val score = if places(i) < places(j) then 1d else if places(i) == places(j) then 0.5d else 0d
          val gamma = math.sqrt(variance) / c
          (variance / c * (score - expected), gamma * variance / (c * c) * expected * (1d - expected))
      Estimate(
        mean = priors(i).mean + contributions.map(_._1).sum,
        deviation =
          math.sqrt(variance * (1d - contributions.map(_._2).sum).max(0.0001d)).max(minimumDeviation),
        games = priors(i).games + 1
      )
