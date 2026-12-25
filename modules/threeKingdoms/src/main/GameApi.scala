package lila.threeKingdoms

import scalalib.actor.AsyncActorSequencers

case class MatchUpdated(game: KingdomGame)

final class GameApi(
    repo: GameRepo,
    streams: GameStreams,
    variantStats: lila.user.VariantStatsApi,
    accounting: GameAccounting,
    conditionalMoves: ConditionalMoves
)(using Executor, Scheduler):
  private val queue = AsyncActorSequencers[GameId](
    Max(32),
    5.minutes,
    10.seconds,
    "threeKingdoms.game",
    lila.mon.asyncActorMonitor.highCardinality
  )

  def act(id: GameId, user: UserId, revision: Int, action: String): Fu[Either[String, KingdomGame]] =
    queue(id):
      repo
        .byId(id)
        .flatMap:
          case None => fuccess(Left("gameNotFound"))
          case Some(g) if action == "leave-computer" && g.source == "computer" && g.botHost.contains(user) =>
            if g.position.finished then fuccess(Right(g))
            else g.resign(user, nowMillis).fold(e => fuccess(Left(e)), next => persist(g, next).map(Right(_)))
          case Some(g) if g.revision != revision => fuccess(Left("staleRevision"))
          case Some(g) =>
            val now = nowMillis
            val next = g.flag(now) match
              case Some(flagged) => Right(flagged)
              case None =>
                action match
                  case "resign" => g.resign(user, now)
                  case "draw" => g.draw(user, now)
                  case "takeback" => g.takeback(user, now)
                  case _ => g.move(user, action, now)
            next match
              case Left(error) => fuccess(Left(error))
              case Right(updated) if updated.revision == g.revision => fuccess(Right(g))
              case Right(updated) => persist(g, updated).map(Right(_))

  private def persist(previous: KingdomGame, next: KingdomGame): Fu[KingdomGame] =
    repo
      .save(previous, next)
      .flatMap:
        case false => fufail("Concurrent Three Kingdoms update")
        case true =>
          streams.publish(next)
          lila.common.Bus.pub(MatchUpdated(next))
          if next.position.finished then conditionalMoves.clear(next) >> settle(next)
          else if next.events.size < previous.events.size then conditionalMoves.clear(next).inject(next)
          else if next.events.size > previous.events.size then playConditional(next)
          else fuccess(next)

  def saveConditional(
      id: GameId,
      user: UserId,
      revision: Int,
      lines: ConditionalMoves.Lines,
      expected: Long
  ): Fu[Long] =
    queue(id):
      repo
        .byId(id)
        .flatMap:
          case Some(game) if game.revision == revision && game.userIds.contains(user) =>
            conditionalMoves.save(game, user, lines, expected)
          case _ => fufail(ConditionalMoves.StalePlan)

  private def playConditional(game: KingdomGame): Fu[KingdomGame] =
    game
      .seats(game.position.turn.ordinal)
      .userId
      .fold(fuccess(game)): user =>
        conditionalMoves
          .snapshot(game, user)
          .flatMap: (version, lines) =>
            lines.headOption.flatMap(_.headOption) match
              case Some(step) if step.actor == game.position.turn.color =>
                game.move(user, step.action, nowMillis) match
                  case Right(next) => persist(game, next)
                  case Left(_) => conditionalMoves.save(game, user, Nil, version).inject(game)
              case _ => fuccess(game)

  def tick(): Funit =
    repo.expired(nowMillis).flatMap { games =>
      games.traverse_ { expired =>
        queue(expired.id) {
          repo
            .byId(expired.id)
            .flatMap:
              case Some(g) => g.flag(nowMillis).fold(funit)(next => persist(g, next).void)
              case _ => funit
        }
      }
    }

  def recoverSettlements(): Funit = repo.unsettled.flatMap(_.traverse_(g => queue(g.id)(settle(g).void)))

  /** Close previously hosted bot duels without performing any engine searches. */
  def finishUnattendedDuels(): Funit = repo.unattendedDuels.flatMap(_.sequentiallyVoid: candidate =>
    queue(candidate.id):
      repo
        .byId(candidate.id)
        .flatMap:
          case Some(g) if g.unattendedDuel => persist(g, g.finishComputerDuel(nowMillis)).void
          case _ => funit)
  def forfeit(id: GameId, user: UserId): Funit = queue(id):
    repo
      .byId(id)
      .flatMap:
        case Some(game)
            if !game.position.finished && game.playerOf(user).exists(game.position.active.contains) =>
          game.resign(user, nowMillis).fold(fufail, next => persist(game, next).void)
        case _ => funit

  def resignAll(user: UserId): Funit = repo
    .activeFor(user)
    .flatMap:
      case Nil => funit
      case games => games.sequentiallyVoid(g => forfeit(g.id, user)).flatMap(_ => resignAll(user))

  private def settle(g: KingdomGame): Fu[KingdomGame] =
    if g.settled then fuccess(g)
    else
      val settled = g.copy(settled = true, revision = g.revision + 1)
      for
        _ <- if g.aborted then funit else variantStats.record(g.variantResult)
        _ <- if g.aborted then funit else accounting.finish(g)
        saved <- repo.save(g, settled)
        current <-
          if saved then
            streams.publish(settled)
            lila.common.Bus.pub(MatchUpdated(settled))
            fuccess(settled)
          else repo.byId(g.id).map(_.getOrElse(g))
      yield current
