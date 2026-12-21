package lila.simul

import scala.concurrent.{ Await, Promise }
import java.util.concurrent.atomic.AtomicInteger
import org.apache.pekko.actor.{ Actor, ActorSystem, Props, Scheduler }
import org.apache.pekko.pattern.ask
import org.apache.pekko.util.Timeout
import reactivemongo.api.AsyncDriver
import chess.{ ByColor, Rated, Status }

import lila.common.Bus
import lila.common.actorBus.*
import lila.core.id.GamePlayerId
import lila.core.LightUser
import lila.core.game.{ Player, Source }
import lila.core.socket.{ IsOnline, SendTo, SocketKit, SocketSend }
import lila.core.userId.UserIdOf
import lila.xiangqi.Xiangqi

class SimulApiTest extends munit.FunSuite:
  // Use the existing isolated CI Mongo service; never connect to the application database.
  private val uri = sys.env.get("LIXIANGQI_SIMUL_TEST_URI").orElse(sys.env.get("LIXIANGQI_IN_PLAY_TEST_URI"))

  test(
    "live completion persists before host score, serializes duplicate finishes, and completes exactly once"
  ):
    assume(uri.isDefined, "Set LIXIANGQI_SIMUL_TEST_URI to an isolated MongoDB")
    withApi: (api, repo, initial, messages, _) =>
      val first = finished(initial, initial.pairings.head.gameId)
      waitFor(api.finishGame(first))
      val one = waitFor(repo.find(initial.id)).get
      assertEquals((one.wins, one.ongoing), (1, 1))
      val scores = messages()
      assertEquals(scores.map(m => (m.message \ "t").as[String]), List("simulScore"))
      assertEquals(scores.head.userId, initial.hostId)
      assertEquals((scores.head.message \ "d" \ "gameId").as[String], first.id.value)
      assertEquals((scores.head.message \ "d" \ "ongoing").as[Int], one.ongoing)
      val last = finished(initial, initial.pairings.last.gameId)
      List(api.finishGame(last), api.finishGame(last), api.finishGame(first)).foreach(waitFor)
      val done = waitFor(repo.find(initial.id)).get
      assert(done.isFinished)
      assertEquals(done.ongoing, 0)
      assertEquals(
        messages().map(m => (m.message \ "t").as[String]),
        List("simulScore", "simulScore", "simulEnd")
      )
      assertEquals(waitFor(repo.find(initial.id)).get.finishedAt, done.finishedAt)

  test("reconciliation of missing and finished boards preserves completion but sends no live score"):
    assume(uri.isDefined, "Set LIXIANGQI_SIMUL_TEST_URI to an isolated MongoDB")
    withApi: (api, repo, initial, messages, gameRepo) =>
      val stale = initial.copy(startedAt = Some(java.time.Instant.ofEpochSecond(nowSeconds - 7200)))
      waitFor(repo.update(stale))
      waitFor(gameRepo.insertDenormalized(finished(stale, stale.pairings.last.gameId)))
      // Cover every sampling residue twice; repeated stale snapshots must be harmless.
      val samples = List.tabulate(200)(i =>
        stale.copy(
          startedAt = Some(java.time.Instant.ofEpochSecond(nowSeconds - 7200 - i))
        )
      )
      waitFor(api.checkOngoingSimuls(samples))
      val repaired = waitFor(repo.find(stale.id)).get
      assert(repaired.isFinished)
      assertEquals(repaired.pairings.head.status, Status.UnknownFinish)
      assertEquals(repaired.pairings.last.status, Status.Mate)
      assertEquals(messages().map(m => (m.message \ "t").as[String]), List("simulEnd"))
      waitFor(api.finishGame(finished(stale, stale.pairings.head.gameId)))
      assertEquals(messages().size, 1)

  private def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)

  private def finished(simul: Simul, id: GameId): Game =
    val game = lila.core.game
      .newGame(
        xiangqi = Xiangqi.Game.initial,
        players = ByColor(
          Player(GamePlayerId("red1"), chess.White, None, isWinner = Some(true), userId = Some(simul.hostId)),
          Player(GamePlayerId("blk1"), chess.Black, None, userId = Some(UserId("guest")))
        ),
        rated = Rated.No,
        source = Source.Simul,
        pgnImport = None
      )
      .withId(id)
      .start
    game.copy(status = Status.Mate, metadata = game.metadata.copy(simulId = Some(simul.id)))

  private def withApi(
      run: (SimulApi, SimulRepo, Simul, () => List[SendTo], lila.game.GameRepo) => Unit
  ): Unit =
    given system: ActorSystem = ActorSystem("simul-finish-fixture")
    given Executor = system.dispatcher
    given Scheduler = system.scheduler
    given play.api.Mode = play.api.Mode.Test
    given Timeout = Timeout(5.seconds)
    val driver = new AsyncDriver()
    val connection = waitFor(driver.connect(uri.get))
    val db = waitFor(
      connection.database("simul_test_" + java.util.UUID.randomUUID().toString.replace("-", ""))
    )
    val gameRepo = lila.game.GameRepo(db.collection("game5"))
    val repo = SimulRepo(db.collection("simul"), gameRepo)
    val initial = SimulFinishTest.fixture
    val collector = system.actorOf(Props(new Actor:
      private var received = List.empty[SendTo]
      def receive =
        case message: SendTo if message.userId == initial.hostId => received = received :+ message
        case "snapshot" => sender() ! received))
    Bus.subscribeActorRef[SendTo](collector)
    val proxy = new lila.core.game.GameProxy:
      def game(id: GameId) = gameRepo.game(id)
      def gameIfPresent(id: GameId) = game(id)
      def updateIfPresent(id: GameId)(f: Update[Game]) = funit
      def pov[U: UserIdOf](id: GameId, user: U) = fuccess(None)
      def upgradeIfPresent(games: List[Game]) = fuccess(games)
      def flushIfPresent(id: GameId) = funit
    val json = JsonView(
      gameRepo,
      LightUser.GetterFallback(id => fuccess(LightUser.fallback(UserName(id.value)))),
      proxy,
      IsOnline(_ => false)
    )
    val reloadCount = AtomicInteger(0)
    val reloadsDone = Promise[Unit]()
    val kit = SocketKit(
      (_, _) => _ => funit,
      _ =>
        SocketSend(message =>
          if message.startsWith("tell/room/version ") && reloadCount.incrementAndGet() == 2 then
            reloadsDone.trySuccess(())
          ()
        ),
      PartialFunction.empty
    )
    val socket = SimulSocket(repo, json, kit, null, null)
    // These collaborators belong to creation/join flows and are not used by either finish entry point.
    val api = SimulApi(
      null,
      gameRepo,
      null,
      lila.core.game.OnStart(_ => funit),
      socket,
      repo,
      null,
      lila.memo.CacheApi()
    )
    try
      waitFor(repo.create(initial))
      run(api, repo, initial, () => waitFor((collector ? "snapshot").mapTo[List[SendTo]]), gameRepo)
      waitFor(reloadsDone.future)
    finally
      Bus.unsubscribeActorRef[SendTo](collector)
      waitFor(db.drop())
      waitFor(driver.close())
      waitFor(system.terminate())
