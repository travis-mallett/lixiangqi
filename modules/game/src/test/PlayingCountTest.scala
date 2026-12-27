package lila.game

import scala.concurrent.Await
import chess.{ ByColor, Clock, Color, Rated, Status }
import reactivemongo.api.AsyncDriver
import scalalib.model.Days

import lila.core.game.{ Player, Source }
import lila.core.id.{ GameId, GamePlayerId }
import lila.xiangqi.Xiangqi

class PlayingCountTest extends munit.FunSuite:
  test("playing counts reflect the latest starts, finishes and aborts for both players"):
    val uri = sys.env.get("LIXIANGQI_IN_PLAY_TEST_URI")
    assume(uri.isDefined)
    given Executor = scala.concurrent.ExecutionContext.global
    def waitFor[A](f: Fu[A]): A = Await.result(f, 20.seconds)
    val driver = new AsyncDriver()
    try
      val connection = waitFor(driver.connect(uri.get))
      val db = waitFor(connection.database("playing_count_test_" + java.util.UUID.randomUUID().toString))
      try
        val games = new GameRepo(db.collection("game5"))
        val alice = UserId("alice")
        val bob = UserId("bob")
        val carol = UserId("carol")
        def start(id: String, opponent: UserId, postal: Boolean): GameId =
          val game = lila.core.game
            .newGame(
              xiangqi = Xiangqi.Game.initial,
              players = ByColor(
                Player(GamePlayerId("red1"), Color.White, None, userId = Some(alice)),
                Player(GamePlayerId("blk1"), Color.Black, None, userId = Some(opponent))
              ),
              rated = Rated.No,
              source = Source.Lobby,
              pgnImport = None,
              daysPerTurn = Option.when(postal)(Days(2)),
              clock =
                Option.unless(postal)(Clock(Clock.Config(Clock.LimitSeconds(300), Clock.IncrementSeconds(0))))
            )
            .withId(GameId(id))
            .start
          waitFor(games.insertDenormalized(game))
          game.id

        def counts = List(alice, bob, carol).map(id => waitFor(games.countPlaying(id)))
        assertEquals(counts, List(0, 0, 0))
        val timed = start("timed001", bob, postal = false)
        assertEquals(counts, List(1, 1, 0))
        val postal = start("post0001", carol, postal = true)
        assertEquals(counts, List(2, 1, 1))
        waitFor(games.finish(timed, Some(Color.White), Some(alice), Status.Resign))
        assertEquals(counts, List(1, 0, 1))
        waitFor(games.finish(postal, None, None, Status.Aborted))
        assertEquals(counts, List(0, 0, 0))
      finally waitFor(db.drop())
    finally waitFor(driver.close())
