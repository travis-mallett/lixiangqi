package lila.tournament

import chess.{ Clock, Rated }
import lila.core.tournament.Status
import lila.gathering.Payouts

final class TournamentPrizeTest extends munit.FunSuite:
  private def tournament = Tournament(
    id = TourId("prize001"),
    name = "Club night",
    status = Status.created,
    clock = Clock.Config(Clock.LimitSeconds(300), Clock.IncrementSeconds(0)),
    minutes = 45,
    variant = chess.variant.Standard,
    position = None,
    rated = Rated.No,
    conditions = TournamentCondition.All.empty,
    schedule = None,
    nbPlayers = 0,
    createdAt = nowInstant,
    createdBy = UserId.lichess,
    startsAt = nowInstant.plusMinutes(10)
  )

  test("only organizer-advertised prizes without official payouts need a disclaimer"):
    val advertised = tournament.copy(description = Some("Cash prize for the winner"))
    assert(advertised.hasUnofficialPrize)
    assert(!advertised.copy(payouts = Some(Payouts("100/50"))).hasUnofficialPrize)
    assert(!tournament.hasUnofficialPrize)

  test("prize restrictions cover official payouts even when no prize is mentioned"):
    val paid = tournament.copy(payouts = Some(Payouts("100/50")))
    assert(paid.hasPrize)
    assert(!paid.hasUnofficialPrize)
    assert(tournament.copy(name = "Cash prize").hasPrize)
    assert(!tournament.hasPrize)

  test("scheduled events use their configured payouts"):
    val scheduled = tournament.copy(
      name = "Prize series",
      schedule = Some(Scheduled(Schedule.Freq.Daily, java.time.LocalDateTime.of(2026, 1, 1, 12, 0)))
    )
    assert(!scheduled.hasUnofficialPrize)
    assert(!scheduled.hasPrize)
    assert(scheduled.copy(payouts = Some(Payouts("100"))).hasPrize)
