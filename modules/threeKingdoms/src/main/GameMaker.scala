package lila.threeKingdoms

import lila.db.dsl.{ *, given }

final class GameMaker(repo: GameRepo, challenges: Coll)(using Executor):
  private[threeKingdoms] def existing(id: GameId) = repo.existingForStart(id)

  def completeLocal(result: LocalCompletion): Fu[KingdomGame] =
    def save(remaining: Int): Fu[KingdomGame] =
      if remaining == 0 then fufail("Could not allocate a local game ID")
      else
        val candidate = result.allocate()
        challenges
          .exists($id(candidate.id))
          .flatMap:
            case true => save(remaining - 1)
            case false =>
              // The unique game ID and receipt indexes arbitrate concurrent inserts.
              repo
                .insertLocal(candidate, result.receipt)
                .inject(candidate)
                .recoverWith:
                  case e: reactivemongo.api.commands.WriteResult if lila.db.isDuplicateKey(e) =>
                    result.receipt.fold(save(remaining - 1)): key =>
                      repo
                        .localByReceipt(key)
                        .flatMap:
                          case Some(previous) => fuccess(previous)
                          case None => save(remaining - 1)
    save(5)

  def seats(ids: Vector[UserId]): Fu[Vector[Seat]] =
    fuccess(ids.map(id => Seat(Some(id), None)))

  def create(
      seats: Vector[Seat],
      config: ClockConfig,
      source: String,
      id: GameId = GameId(scalalib.SecureRandom.nextString(GameId.size)),
      initial: Position = Position.initial,
      tournament: Option[TourId] = None
  ): Fu[KingdomGame] =
    val now = nowInstant
    val game = KingdomGame(
      id,
      seats,
      initial,
      initial,
      ClockState.start(config, now.toEpochMilli),
      now,
      now,
      source = source,
      tournamentId = tournament
    )
    require(source != "pool", "Catalogue variants do not have rated pools")
    repo
      .insert(game)
      .map: _ =>
        lila.common.Bus.pub(MatchUpdated(game))
        game
      .recoverWith:
        case e: reactivemongo.api.commands.WriteResult if lila.db.isDuplicateKey(e) =>
          repo
            .byId(id)
            .flatMap:
              case Some(existing)
                  if existing.seats.map(s => s.userId -> s.aiLevel) == seats
                    .map(s => s.userId -> s.aiLevel) &&
                    existing.source == source && existing.initial == initial && existing.clock.config == config =>
                fuccess(existing)
              case _ => fufail("Three Kingdoms game ID collision")

  def computer(user: UserId, color: Kingdom, level: Int, config: ClockConfig): Fu[KingdomGame] =
    seats(Vector(user)).flatMap: human =>
      create(
        Kingdom.values.toVector.map(k => if k == color then human.head else Seat(None, Some(level))),
        config,
        "computer"
      )
