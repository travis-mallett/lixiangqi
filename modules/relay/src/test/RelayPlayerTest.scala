package lila.relay

class RelayPlayerTest extends munit.FunSuite:

  test("dr. and prof."):
    assertEquals(RelayPlayerLine.tokenize("Pieper, Thomas Dr."), "pieper thomas")
    assertEquals(RelayPlayerLine.tokenize("Dr. Pieper Thomas"), "pieper thomas")
    assertEquals(RelayPlayerLine.tokenize("Prof. Pieper Thomas"), "pieper thomas")
    assertEquals(RelayPlayerLine.tokenize("Prof. Pieper Thomas Dr."), "pieper thomas")

  test("external player title"):
    assertEquals(RelayPlayerLine.tokenize("GM Pieper Thomas"), "pieper thomas")
    assertEquals(RelayPlayerLine.tokenize("IGM Hu, Ronghua"), "hu ronghua")
    assertEquals(RelayPlayerLine.tokenize("Alice the BOT"), "alice bot the")
    assertEquals(RelayPlayerLine.tokenize("Some IM name"), "im name some")

  test("comma"):
    assertEquals(RelayPlayerLine.tokenize("Zimmer, Gerald"), "gerald zimmer")
    assertEquals(RelayPlayerLine.tokenize("Zimmer,Gerald"), "gerald zimmer")

  test("sorting by score"):
    val p1 = RelayPlayer(
      player = dummyPlayer("Alice", 2000),
      ratingsMap = ratingsMap(2000),
      score = Some(3.0f),
      ratingDiffs = Map.empty,
      performances = Map.empty,
      tiebreaks = None,
      rank = None,
      games = Vector.empty
    )
    val p2 = p1.copy(player = dummyPlayer("Bob", 2100), score = Some(4.0f))
    val p3 = p1.copy(player = dummyPlayer("Carol", 2200), score = Some(2.0f))
    val p4 = p1.copy(player = dummyPlayer("Dave", 2300), score = None)
    val sorted = List(p1, p2, p3, p4).sortedReverse
    assertEquals(
      sorted.map(_.player.player.name.map(_.value)),
      List("Bob".some, "Alice".some, "Carol".some, "Dave".some)
    )

  test("sorting by tiebreakpoints"):
    import chess.tiebreak.*
    val tb1 = Seq(DirectEncounter -> TiebreakPoint(2), SonnebornBerger(CutModifier.None) -> TiebreakPoint(5))
    val tb2 = Seq(DirectEncounter -> TiebreakPoint(1), SonnebornBerger(CutModifier.None) -> TiebreakPoint(4))
    val p1 = RelayPlayer(
      dummyPlayer("Alice", 2000),
      ratingsMap(2000),
      Some(3.0f),
      Map.empty,
      Map.empty,
      Some(tb1),
      None,
      Vector.empty
    )
    val p2 = RelayPlayer(
      dummyPlayer("Bob", 2100),
      ratingsMap(2100),
      Some(3.0f),
      Map.empty,
      Map.empty,
      Some(tb2),
      None,
      Vector.empty
    )
    val sorted = List(p1, p2).sortedReverse
    assertEquals(sorted.map(_.player.player.name.map(_.value)), List("Bob".some, "Alice".some))

  test("sorting by rating"):
    val p1 = RelayPlayer(
      dummyPlayer("Alice", 2000),
      ratingsMap(2000),
      Some(3.0f),
      Map.empty,
      Map.empty,
      None,
      None,
      Vector.empty
    )
    val p2 = RelayPlayer(
      dummyPlayer("Bob", 2100),
      ratingsMap(2100),
      Some(3.0f),
      Map.empty,
      Map.empty,
      None,
      None,
      Vector.empty
    )
    val sorted = List(p1, p2).sortedReverse
    assertEquals(sorted.map(_.player.player.name.map(_.value)), List("Bob".some, "Alice".some))

  test("sorting by name"):
    val p1 = RelayPlayer(
      dummyPlayer("Alice", 2000),
      ratingsMap(2000),
      Some(3.0f),
      Map.empty,
      Map.empty,
      None,
      None,
      Vector.empty
    )
    val p2 = RelayPlayer(
      dummyPlayer("Bob", 2000),
      ratingsMap(2000),
      Some(3.0f),
      Map.empty,
      Map.empty,
      None,
      None,
      Vector.empty
    )
    val sorted = List(p2, p1).sortedReverse
    assertEquals(sorted.map(_.player.player.name.map(_.value)), List("Alice".some, "Bob".some))

  def dummyPlayer(name: String, rating: Int): lila.study.StudyPlayer.WithFed =
    import lila.study.StudyPlayer
    StudyPlayer.WithFed(
      player = StudyPlayer(
        playerId = None,
        name = Some(chess.PlayerName(name)),
        rating = Some(chess.IntRating(rating)),
        title = None,
        team = None
      ),
      fed = None
    )

  def ratingsMap(rating: Int): Map[lila.core.playerDirectory.RatingCategory, chess.IntRating] =
    Map(lila.core.playerDirectory.RatingCategory.standard -> chess.IntRating(rating))

  test("multiple games by one team member count toward both the player and the team"):
    import lila.xiangqi.Xiangqi.{ BySide, GamePoints, Side }
    import RelayRound.{ CustomPoints, CustomScoring }
    def result(name: String, id: String, points: String, scoring: Option[CustomScoring] = None) =
      val game = RelayPlayer.Game(
        RelayRoundId("round001"),
        StudyChapterId(id),
        dummyPlayer("Opponent", 2000),
        Side.Red,
        GamePoints.fromResult(points),
        chess.Rated.No,
        lila.core.playerDirectory.RatingCategory.standard,
        customScoring = scoring.map(s => BySide(s, s)),
        unplayed = false,
        ongoing = points == "*"
      )
      RelayPlayer.empty(dummyPlayer(name, 2000)).copy(score = game.playerScore, games = Vector(game))
    val team = RelayTeam
      .TeamWithGames("North", scala.collection.immutable.SeqMap.empty)
      .add(result("Li", "board001", "1-0"))
      .add(result("Gu", "board002", "1-0"))
      .add(result("Li", "board003", "1/2-1/2"))
      .add(result("Li", "board004", "*"))
    val player = team.players("Li")
    assertEquals(player.games.map(_.id.value), Vector("board001", "board003", "board004"))
    assertEquals(player.score, Some(1.5f))
    assertEquals(team.points, Some(2.5f))

    val scoring = Some(CustomScoring(CustomPoints(3f), CustomPoints(1f)))
    val custom = RelayTeam
      .TeamWithGames("South", scala.collection.immutable.SeqMap.empty)
      .add(result("Ma", "board005", "*", scoring))
      .add(result("Ma", "board006", "1-0", scoring))
      .add(result("Ma", "board007", "1/2-1/2", scoring))
    assertEquals(custom.players("Ma").score, Some(4f))
    assertEquals(custom.points, Some(4f))
