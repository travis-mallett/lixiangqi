package lila.swiss

import chess.{ Clock, Rated }

final class SwissPrizeTest extends munit.FunSuite:
  private def swiss(description: Option[String] = None, payouts: Option[Payouts] = None) =
    val start = nowInstant.plusMinutes(10)
    Swiss(
      id = SwissId("prize001"),
      name = "Club night",
      clock = Clock.Config(Clock.LimitSeconds(300), Clock.IncrementSeconds(0)),
      variant = chess.variant.Standard,
      round = SwissRoundNumber(0),
      nbPlayers = 0,
      nbOngoing = 0,
      createdAt = nowInstant,
      createdBy = UserId("organizer"),
      teamId = TeamId("river-club"),
      startsAt = start,
      nextRoundAt = Some(start),
      finishedAt = None,
      settings = Swiss.Settings(
        nbRounds = 5,
        rated = Rated.No,
        description = description,
        payouts = payouts,
        position = None,
        conditions = SwissCondition.All.empty,
        roundInterval = 1.minute,
        forbiddenPairings = "",
        manualPairings = ""
      )
    )

  test("only advertised Swiss prizes without official payouts need the organizer notice"):
    val advertised = Some("Cash prize for the winner")
    assert(swiss(advertised).hasUnofficialPrize)
    assert(!swiss(advertised, Some(Payouts("100/50"))).hasUnofficialPrize)
    assert(!swiss().hasUnofficialPrize)

  test("Swiss restrictions cover explicit payouts even without prize wording"):
    assert(swiss(payouts = Some(Payouts("100/50"))).hasPrize)
    assert(swiss(Some("Cash prize")).hasPrize)
    assert(!swiss().hasPrize)
