package lila.core

import lila.core.id.GameId
import lila.core.userId.UserId
import lila.xiangqi.{ GameVariant, VariantPolicy }

object variantStats:
  def estimateSource(source: String): Boolean = Set("friend", "lobby", "seek", "api", "pool").contains(source)

  case class Estimate(mean: Double = 1500d, deviation: Double = 350d, games: Int = 0):
    require(mean.isFinite && deviation.isFinite && deviation > 0 && games >= 0)
    def displayed: Option[Int] = Option.when(games > 0)(math.round(mean).toInt)

  case class Stats(
      userId: UserId,
      variant: GameVariant,
      human: Int = 0,
      computer: Int = 0,
      mixed: Int = 0,
      bestBot: Option[Int] = None,
      estimate: Estimate = Estimate()
  ):
    def total: Int = human + computer + mixed

  case class Participant(userId: Option[UserId], bot: Boolean, level: Option[Int], place: Double)

  /** Durable, version-independent facts. A three-seat match is one result. */
  case class Result(
      id: GameId,
      variant: GameVariant,
      at: Instant,
      participants: Vector[Participant],
      normalStart: Boolean,
      assisted: Boolean,
      integrityKnown: Boolean,
      played: Boolean,
      source: String
  ):
    require(VariantPolicy.isCatalogue(variant))
    require(participants.size == variant.playerCount)
    require(participants.forall(p => p.place.isFinite && p.place >= 1 && p.place <= participants.size))
    def users: List[UserId] = participants.flatMap(_.userId).distinct.toList
    def eligible: Boolean = normalStart && !assisted && played &&
      estimateSource(source) &&
      participants.forall(p => !p.bot && p.userId.nonEmpty) && users.size == participants.size

    def add(stats: Stats, eligibleUsers: Set[UserId]): Stats =
      val opponents = participants.filterNot(_.userId.contains(stats.userId))
      val onlyBots = opponents.forall(_.bot)
      val mixed = !onlyBots && participants.exists(_.bot)
      val milestone = Option.when(
        onlyBots && normalStart && !assisted && integrityKnown && played && eligibleUsers.contains(
          stats.userId
        ) &&
          participants.exists(p => p.userId.contains(stats.userId) && p.place == 1d) &&
          opponents.forall(_.level.nonEmpty)
      )(opponents.flatMap(_.level).min)
      stats.copy(
        human = stats.human + (if !onlyBots && !mixed then 1 else 0),
        computer = stats.computer + (if onlyBots then 1 else 0),
        mixed = stats.mixed + (if mixed then 1 else 0),
        bestBot = (stats.bestBot.toList ++ milestone.toList).maxOption
      )
