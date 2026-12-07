package lila.swiss

class PairingSystemTest extends munit.FunSuite:
  private val users = (1 to 5).map(i => i -> UserId(s"player$i")).toMap

  test("preserve colors and award the unpaired player a bye"):
    assertEquals(
      PairingSystem.parse(users, List("3", "1 3", "4 2", "5 0")),
      List(
        Right(SwissPairing.Pending(users(1), users(3))),
        Right(SwissPairing.Pending(users(4), users(2))),
        Left(SwissPairing.Bye(users(5)))
      )
    )

  test("reject partial, duplicate and malformed pairings before starting a round"):
    List(Nil, List("2", "1 3"), List("2", "1 3", "3 0"), List("1", "1")).foreach: output =>
      intercept[IllegalArgumentException](PairingSystem.parse(users, output))
    intercept[NoSuchElementException](PairingSystem.parse(users, List("1", "1 9")))
