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
    def teamWithGames(name: String, players: RelayPlayer*) =
      players.foldLeft(RelayTeam.TeamWithGames(name, scala.collection.immutable.SeqMap.empty)): (team, p) =>
        team.add(p).getOrElse(fail("Missing player identity"))
    val team = teamWithGames(
      "North",
      result("Li", "board001", "1-0"),
      result("Gu", "board002", "1-0"),
      result("Li", "board003", "1/2-1/2"),
      result("Li", "board004", "*")
    )
    val player = team.players("Li")
    assertEquals(player.games.map(_.id.value), Vector("board001", "board003", "board004"))
    assertEquals(player.score, Some(1.5f))
    assertEquals(team.points, Some(2.5f))

    val scoring = Some(CustomScoring(CustomPoints(3f), CustomPoints(1f)))
    val custom = teamWithGames(
      "South",
      result("Ma", "board005", "*", scoring),
      result("Ma", "board006", "1-0", scoring),
      result("Ma", "board007", "1/2-1/2", scoring)
    )
    assertEquals(custom.players("Ma").score, Some(4f))
    assertEquals(custom.points, Some(4f))

  test("team matches count both players or neither, including games in progress"):
    import chess.format.pgn.PgnStr
    import lila.core.playerDirectory.{ Federation, RatingCategory }
    import lila.study.{ MultiPgn, StudyPlayer }
    import lila.xiangqi.Xiangqi.{ Side, Score as Points }
    import RelayTeam.*
    given Federation.Guess = _ => None

    val empty = TeamMatch(
      RelayRoundId("round001"),
      Pair("North", "South").map(TeamWithGames(_, scala.collection.immutable.SeqMap.empty)),
      Nil,
      None
    )
    def add(m: TeamMatch, red: String, black: String, result: String, ids: String = "") =
      val pgn = PgnStr(s"""[Red "$red"]
                          |[Black "$black"]
                          |[RedTeam "North"]
                          |[BlackTeam "South"]
                          |[Result "$result"]
                          |$ids
                          |
                          |1. a4a5 h10g8 $result""".stripMargin)
      val game = RelayFetch.multiPgnToGames.either(MultiPgn(List(pgn))).fold(e => fail(e.getMessage), _.head)
      for
        players <- StudyPlayer.fromTags(game.tags)
        redTeam <- players.red.team
        games = players.mapWithSide: (side, player) =>
          RelayPlayer.Game(
            m.roundId,
            StudyChapterId(s"board00${m.games.size + 1}"),
            player,
            side,
            game.points,
            chess.Rated.No,
            RatingCategory.standard,
            unplayed = false,
            ongoing = game.points.isEmpty
          )
        updated <- m.add(redTeam, games)
      yield updated

    val draw = add(empty, "Li", "Wang", "1/2-1/2").get
    assertEquals(draw.pointsPair, Some(Pair(Points.Half, Points.Half)))
    assertEquals(draw.teams.map(_.points), Pair(Option(0.5f), Option(0.5f)))
    for result <- List("1/2-1/2", "*") do
      assertEquals(add(draw, "Zhao", "?", result), None)
      assertEquals(add(draw, "unknown", "Chen", result), None)
      assertEquals(add(draw, "?", "?", result), None)

    for placeholder <- List("?", "Unknown", "  ") do
      val tags = chess.format.pgn.Tags(
        List(chess.format.pgn.Tag("Red", "Li"), chess.format.pgn.Tag("Black", placeholder))
      )
      val players = StudyPlayer.fromTags(tags).get
      assertEquals(players.red.id, Some("Li"))
      assertEquals(players.black.id, None)

    val blackId = """[BlackPlayerId "wxf:chen"]"""
    val live = add(draw, "Zhao", "?", "*", blackId).get
    assertEquals(live.games.map(_.pov), List(Side.Red, Side.Red))
    assertEquals(live.pointsPair, None)
    assert(live.povMatches.forall(m => !m.isFinished))
    assert(live.teams.b.players.contains("wxf:chen"))

    val done = add(draw, "Zhao", "?", "1/2-1/2", blackId).get
    assertEquals(done.teams.map(_.points), Pair(Option(1f), Option(1f)))
    assertEquals(done.pointsPair, Some(Pair(Points.Half, Points.Half)))
    assert(done.povMatches.forall(_.isFinished))

    val reversed = add(draw.swap, "Zhao", "?", "1-0", blackId).get
    assertEquals(reversed.games.head.pov, Side.Black)
    assertEquals(reversed.teams.map(_.points), Pair(Option(0.5f), Option(1.5f)))
    assertEquals(reversed.pointsPair, Some(Pair(Points.Zero, Points.One)))
