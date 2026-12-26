package lila.challenge

class ChallengeBulkSetupTest extends munit.FunSuite:
  import ChallengeBulkSetup.*

  test("the ten-minute allowance follows the cost per game independently of the request cap"):
    assertEquals(maxGames, 500)
    assertEquals(Rate.Standard.maxGamesPerTenMinutes, 500)
    assertEquals(Rate.Elevated.maxGamesPerTenMinutes, 1500)
    Rate.values.foreach: rate =>
      assertEquals(rate.maxGamesPerTenMinutes * rate.costPerGame, tenMinuteCredits)
