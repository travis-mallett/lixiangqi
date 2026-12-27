package lila.swiss

import chess.{ Clock, IntRating, Rated }
import chess.rating.RatingProvisional

import java.nio.charset.StandardCharsets.UTF_8
import java.nio.file.{ Files, Path }

final class SwissTrfTest extends munit.FunSuite:

  private val supplementary = "\uD840\uDC00"
  private val names = List(
    "a" * 30 -> ("a" * 30),
    "象棋大师" -> "象棋大师",
    "棋" * 15 -> ("棋" * 11),
    supplementary * 20 -> (supplementary * 8),
    supplementary * 30 -> (supplementary * 8),
    ("a" * 28 + "棋" + supplementary) -> ("a" * 28 + "棋"),
    ("a" + supplementary * 7 + "象b语") -> ("a" + supplementary * 7 + "象b")
  )
  private val eventId = SwissId("swiss001")

  private def event(round: Int, players: Int) = Swiss(
    id = eventId,
    name = "象棋大赛",
    clock = Clock.Config(Clock.LimitSeconds(300), Clock.IncrementSeconds(0)),
    variant = chess.variant.Standard,
    round = SwissRoundNumber(round),
    nbPlayers = players,
    nbOngoing = 0,
    createdAt = nowInstant,
    createdBy = UserId("organizer"),
    teamId = TeamId("river-club"),
    startsAt = nowInstant,
    nextRoundAt = None,
    finishedAt = None,
    settings = Swiss.Settings(
      nbRounds = 3,
      rated = Rated.No,
      description = None,
      payouts = None,
      position = None,
      conditions = SwissCondition.All.empty,
      roundInterval = 1.minute,
      forbiddenPairings = "",
      manualPairings = ""
    )
  )

  private def player(id: UserId, rating: Int) = SwissPlayer(
    id = SwissPlayer.makeId(eventId, id),
    swissId = eventId,
    userId = id,
    rating = IntRating(rating),
    provisional = RatingProvisional.No,
    points = SwissPoints.fromDoubled(0),
    tieBreak = Swiss.TieBreak(0),
    performance = None,
    score = Swiss.Score(0),
    absent = false,
    byes = Set.empty
  )

  private def win(round: Int, white: UserId, black: UserId) = SwissPairing(
    id = GameId(s"game000$round"),
    swissId = eventId,
    round = SwissRoundNumber(round),
    white = white,
    black = black,
    status = Right(Some(Color.White))
  )

  test("public names and internal labels preserve exact UTF-8 player and round columns"):
    val swiss = event(2, 3)
    names.foreach: (name, prefix) =>
      val p = player(UserId(name), 1999)
      val ids = Map(p.userId -> 1, UserId("other") -> 2, UserId("third") -> 3)
      val games = List(win(1, p.userId, UserId("other")), win(2, UserId("third"), p.userId))
      val pairings = SwissPairing.toMap(games)(p.userId)
      val sheet = SwissSheet.one(swiss, pairings, p)
      List(false -> prefix, true -> "player-1").foreach: (ascii, label) =>
        val row = SwissTrf.playerLine(swiss, ids, ascii)(p, pairings, sheet)
        val bytes = row.getBytes(UTF_8)
        def columns(first: Int, last: Int) = new String(bytes.slice(first - 1, last), UTF_8)
        if ascii then assert(bytes.forall(_ >= 0))
        assertEquals(columns(1, 8), "001    1")
        assertEquals(columns(15, 47), label + " " * (33 - label.getBytes(UTF_8).length))
        assertEquals(columns(48, 52), " 1999")
        assertEquals(columns(81, 84), " 1.0")
        assertEquals(columns(92, 99), "   2 w 1")
        assertEquals(columns(102, 109), "   3 b 0")
        assertEquals(bytes.length, 109)

  private def installedEngine: Option[Path] =
    val cwd = Path.of("").toAbsolutePath.normalize()
    val root = if cwd.endsWith(Path.of("modules", "swiss")) then cwd.getParent.getParent else cwd
    sys.env
      .get("SWISS_BBPAIRING")
      .map(Path.of(_))
      .orElse:
        List(".tools/swiss/bbpPairings.exe", ".runtime/swiss/bbpPairings.exe", ".tools/swiss/bbpPairings")
          .map(root.resolve(_))
          .find(path => Files.isRegularFile(path) && Files.isExecutable(path))

  test("the installed Dutch engine pairs Han names for three rounds with unique opponents and byes"):
    val engine = installedEngine
    assume(engine.isDefined, "Install the native engine with scripts/swiss/install.py or set SWISS_BBPAIRING")
    val users = names.take(5).zipWithIndex.map { case ((name, _), i) => (i + 1) -> UserId(name) }.toMap
    val ids = users.map(_.swap)
    var players = users.toList.sortBy(_._1).map((number, id) => player(id, 2000 - number))
    var games = List.empty[SwissPairing]
    var byes = Set.empty[UserId]
    for round <- 1 to 3 do
      val swiss = event(round - 1, users.size)
      val history = SwissPairing.toMap(games)
      val rows = players.map: p =>
        val pairings = history.getOrElse(p.userId, Map.empty)
        val sheet = SwissSheet.one(swiss, pairings, p)
        SwissTrf.playerLine(swiss, ids, asciiNames = true)(p, pairings, sheet)
      val lines = List(s"012 ${swiss.name}", "XXR 3", "XXC white1", "XXP 1 4") ++ rows
      val result = PairingSystem.run(engine.get.toString, lines, users)
      val paired = result.collect { case Right(p) => win(round, p.white, p.black) }
      val resting = result.collect { case Left(bye) => bye.player }
      assertEquals(paired.size, 2)
      assertEquals(resting.size, 1)
      assertEquals((paired.flatMap(_.players) ++ resting).toSet, ids.keySet)
      assert(!byes(resting.head))
      byes += resting.head
      players = players.map: p =>
        if p.userId == resting.head then p.copy(byes = p.byes + SwissRoundNumber(round)) else p
      games = paired ::: games
      val opponents = games.map(_.players.toSet)
      assertEquals(opponents.distinct.size, games.size)
      assert(!opponents.contains(Set(users(1), users(4))))
