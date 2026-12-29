package lila.swiss

import chess.IntRating
import chess.rating.RatingProvisional

class SwissRoundResultTest extends munit.FunSuite:
  import BsonHandlers.given
  import SwissSheet.Outcome.*

  private val event = SwissId("swiss001")
  private val alice = UserId("alice")
  private val bob = UserId("bob")
  private val codec = summon[lila.db.BSON[SwissPairing]]

  private def player(id: UserId, byes: Set[Int] = Set.empty) = SwissPlayer(
    id = SwissPlayer.makeId(event, id),
    swissId = event,
    userId = id,
    rating = IntRating(1500),
    provisional = RatingProvisional.No,
    points = SwissPoints.fromDoubled(0),
    tieBreak = Swiss.TieBreak(0),
    performance = None,
    score = Swiss.Score(0),
    absent = false,
    byes = SwissRoundNumber.from(byes)
  )

  private val pairing = SwissPairing(
    id = GameId("round002"),
    swissId = event,
    round = SwissRoundNumber(2),
    white = alice,
    black = bob,
    status = SwissPairing.ongoing
  )

  test("a late join, assigned bye and absence carry different points across a stored round"):
    val players = List(player(alice), player(bob, Set(1)))
    val rounds = SwissRoundNumber.from(List(1, 2, 3))
    val stored = codec.read(codec.write(pairing.copy(status = Right(None))))
    val sheets = SwissSheet.many(rounds, players, SwissPairing.toMap(List(stored)))
    assertEquals(sheets.map(_.outcomes), List(List(Late, Draw, Absent), List(Bye, Draw, Absent)))
    assertEquals(sheets.map(_.points.value), List(1f, 1.5f))
    assertEquals(sheets.map(_.pointsAfterRound(SwissRoundNumber(1)).value), List(0.5f, 1f))

  test("a pending game awards no points and a forfeit credits the opposite seat after reload"):
    val players = List(player(alice), player(bob))
    val rounds = List(pairing.round)
    def outcomes(game: SwissPairing) =
      val restored = codec.read(codec.write(game))
      val sheets = SwissSheet.many(rounds, players, SwissPairing.toMap(List(restored)))
      sheets.map(sheet => sheet.outcomes.head -> sheet.points.value)

    assertEquals(outcomes(pairing), List(Ongoing -> 0f, Ongoing -> 0f))
    assertEquals(outcomes(pairing.forfeit(alice)), List(ForfeitLoss -> 0f, ForfeitWin -> 1f))
    assertEquals(outcomes(pairing.forfeit(bob)), List(ForfeitWin -> 1f, ForfeitLoss -> 0f))
    assertEquals(outcomes(pairing.copy(status = Right(Some(Color.Black)))), List(Loss -> 0f, Win -> 1f))

  test("manual pairings cannot reuse a seat across boards or byes, including case changes"):
    assert(SwissManualPairing.validate("Alice Bob\nClara Dana\nEve 1"))
    for invalid <- List(
        "Alice ALICE",
        "Alice Bob\nClara ALICE",
        "Alice Bob\nBOB 1",
        "Alice 1\nBob ALICE",
        "Alice 1\nALICE 1",
        "Alice Bob\nClara"
      )
    do assert(!SwissManualPairing.validate(invalid), invalid)
