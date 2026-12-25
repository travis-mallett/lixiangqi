package lila.core.game

import chess.{ ByColor, Clock, Color, Rated, Status }
import lila.core.id.GamePlayerId
import lila.core.pool.*
import lila.core.rank.RankTrackId
import lila.core.socket.Sris
import lila.core.userId.UserId
import lila.xiangqi.Xiangqi

class GamePresenceTest extends munit.FunSuite:
  private val featured = PoolConfigId.from(RankedGame.xiangqiClock, Some(RankedGame.xiangqiMoveTime))
  private val casualClock = Clock.Config(Clock.LimitSeconds(300), Clock.IncrementSeconds(0))
  private val casualLimit = MoveTimeLimit(60, Some(MoveTimeLimit.FirstPhase(moves = 3, seconds = 30)))
  private val casual = PoolConfigId.from(casualClock, Some(casualLimit))
  private val jieqiPool = PoolConfigId("jieqi-v1-ranked-10+0-m60-30x3")
  private val pools = new PoolApi:
    def setOnlineSris(ids: Sris): Unit = ()
    def poolRankTracks: Map[PoolConfigId, Option[RankTrackId]] = Map.empty
    def homepagePoolIds = Set(featured, casual, jieqiPool)
    def join(id: PoolConfigId, member: PoolMember): Unit = ()
    def leave(id: PoolConfigId, user: UserId): Unit = ()
    def poolOf(clock: Clock.Config, limit: Option[MoveTimeLimit], variant: lila.xiangqi.GameVariant) = Some(
      if variant == lila.xiangqi.GameVariant.Jieqi then jieqiPool else PoolConfigId.from(clock, limit)
    )

  private def game(source: Source) = newGame(
    xiangqi = Xiangqi.Game.initial,
    players = ByColor(
      Player(GamePlayerId("red1"), Color.white, None),
      Player(GamePlayerId("blk1"), Color.black, None)
    ),
    rated = Rated.No,
    source = source,
    pgnImport = None
  ).sloppy

  test("featured and casual games use the same rooms regardless of client or creation path"):
    for source <- List(Source.Pool, Source.Lobby) do
      val ranked = game(source).copy(
        clock = Some(RankedGame.xiangqiClock.toClock),
        moveTimeLimit = Some(RankedGame.xiangqiMoveTime)
      )
      assertEquals(GamePresence(ranked, pools), Some(featured.value) -> None)
      val quick = game(source).copy(clock = Some(casualClock.toClock), moveTimeLimit = Some(casualLimit))
      assertEquals(GamePresence(quick, pools), Some(casual.value) -> Some("other"))

  test("custom, friend and computer categories and finished games"):
    assertEquals(GamePresence(game(Source.Lobby), pools), Some("lobby") -> Some("other"))
    assertEquals(GamePresence(game(Source.Friend), pools), Some("friend") -> None)
    assertEquals(GamePresence(game(Source.Ai), pools), Some("ai") -> None)
    val positionAi = game(Source.Position).updatePlayer(Color.black, _.copy(aiLevel = Some(98)))
    assertEquals(GamePresence(positionAi, pools), Some("ai") -> None)
    for status <- List(Status.Aborted, Status.Resign, Status.Mate, Status.Draw) do
      assertEquals(GamePresence(game(Source.Lobby).copy(status = status), pools), None -> None)

  test("Jieqi uses distinct computer, friend and rated rooms and excludes finished games"):
    def jieqi(source: Source) = game(source).copy(
      xiangqi = lila.xiangqi.Jieqi.initial().toOption.get,
      clock = Some(RankedGame.jieqiClock.toClock),
      moveTimeLimit = Some(RankedGame.jieqiMoveTime)
    )
    assertEquals(GamePresence(jieqi(Source.Pool), pools), Some(jieqiPool.value) -> None)
    assertEquals(GamePresence(jieqi(Source.Friend), pools), Some("jieqi-friend") -> None)
    assertEquals(GamePresence(jieqi(Source.Ai), pools), Some("jieqi-ai") -> None)
    val ai = jieqi(Source.Position).updatePlayer(Color.black, _.copy(aiLevel = Some(1)))
    assertEquals(GamePresence(ai, pools), Some("jieqi-ai") -> None)
    for source <- List(Source.Pool, Source.Friend, Source.Ai) do
      assertEquals(GamePresence(jieqi(source).copy(status = Status.Mate), pools), None -> None)

  test("estimated Elo openings cover every two-seat catalogue variant without a clock restriction"):
    import lila.xiangqi.VariantPolicy
    val base = game(Source.Friend)
    for variant <- VariantPolicy.catalogue.filter(_.playerCount == 2) do
      val opening = base.copy(
        xiangqi = variant.initialGame(None, variant.defaultRuleset).toOption.get,
        players = base.players.map(p => p.copy(userId = Some(UserId(p.color.fold("alice", "bob")))))
      )
      assert(opening.rankedNoStart, variant.key)
      assert(opening.copy(clock = Some(casualClock.toClock)).rankedNoStart)
      assert(opening.copy(daysPerTurn = Some(scalalib.model.Days(3))).rankedNoStart)
      assert(!opening.copy(metadata = opening.metadata.copy(assisted = true)).rankedNoStart)
      assert(!opening.copy(players = base.players).rankedNoStart)
      assert(
        !opening
          .copy(metadata = opening.metadata.copy(tournamentId = Some(lila.core.id.TourId("testtour"))))
          .rankedNoStart
      )

  test("a ranked Banqi game still needs a reply after the first flip for either army"):
    import lila.xiangqi.{ Banqi, XiangqiRules }
    for face <- List('K', 'k') do
      val index = Banqi.inventory.indexOf(face)
      val layout = face.toString + Banqi.inventory.patch(index, "", 1)
      val initial = Banqi.initial(Banqi.Deal.read(layout).toOption.get).toOption.get
      val before = game(Source.Friend).copy(
        xiangqi = initial,
        rated = Rated.Yes,
        rankTrack = Some(RankTrackId.banqi),
        status = Status.Started
      )
      assert(before.abortable)
      val result = XiangqiRules.move(initial, Xiangqi.Uci.unsafe("a1a1")).toOption.get
      val after = before.copy(xiangqi = initial.applyMove(result).toOption.get)
      assert(after.abortable)
      assert(!after.resignable)
      assert(after.rankedNoStart)
      assertEquals(after.turnColor, Color.black)
      assertEquals(GamePresence(after, pools)._1, Some("banqi-friend"))
