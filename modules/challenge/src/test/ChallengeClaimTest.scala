package lila.challenge

import scala.concurrent.Await
import reactivemongo.api.AsyncDriver

import lila.xiangqi.GameVariant

final class ChallengeClaimTest extends munit.FunSuite:
  import Challenge.*

  test("two reads of an open challenge cannot overwrite the first seat claim"):
    val uri = sys.env.get("LIXIANGQI_IN_PLAY_TEST_URI")
    assume(uri.isDefined)
    given Executor = scala.concurrent.ExecutionContext.global
    def waitFor[A](f: Fu[A]): A = Await.result(f, 20.seconds)
    val driver = new AsyncDriver()
    val system = org.apache.pekko.actor.ActorSystem("challenge-claim")
    given Scheduler = system.scheduler
    try
      val connection = waitFor(driver.connect(uri.get))
      val db = waitFor(connection.database("challenge_claim_test_" + java.util.UUID.randomUUID().toString))
      try
        val repo = new ChallengeRepo(db.collection("challenge"))
        val games = new lila.game.GameRepo(db.collection("game5"))
        def build(c: Challenge) =
          val game = ChallengeJoiner.createGame(c, None, None).toOption.get
          game.copy(players = game.players.map: player =>
            player.copy(userId = if player.color == c.finalColor then c.challengerUserId else c.destUserId))
        def accept(c: Challenge) = waitFor(repo.accept(c, build(c), games))
        val open = Challenge.make(
          gameId = GameId("claim001"),
          variant = chess.variant.Standard,
          gameVariant = GameVariant.Banqi,
          ruleset = GameVariant.Banqi.defaultRuleset,
          initialFen = None,
          timeControl = TimeControl.Unlimited,
          rated = chess.Rated.No,
          color = "random",
          challenger = Challenger.Open,
          destUser = None,
          rematchOf = None
        )
        waitFor(repo.insert(open))
        def read = waitFor(repo.byId(open.id)).get
        // Both requests read before either enters the acceptance queue.
        val first = read.setChallenger(None, Some("first"))
        val second = read.setChallenger(None, Some("second"))
        assert(!waitFor(repo.claim(open, None)))
        assert(waitFor(repo.claim(first, Some(chess.White))))
        assert(!waitFor(repo.claim(second, Some(chess.Black))))
        val stored = read
        assertEquals(stored.challenger, first.challenger)
        assertEquals(stored.colorChoice, ColorChoice.White)
        assertEquals(stored.finalColor, chess.White)
        given Option[Me] = None
        assert(!stored.isFor(Some("first")))
        assert(stored.isFor(Some("second")))
        assert(!accept(second))
        waitFor(repo.cancel(stored))
        assert(!accept(stored))
        assert(!waitFor(games.exists(stored.gameId)))
        val another = open.copy(id = ChallengeId("claim002"))
        waitFor(repo.insert(another))
        waitFor(repo.cancel(another))
        assert(!waitFor(repo.claim(another.setChallenger(None, Some("third")), None)))
        assert(waitFor(repo.byId(another.id)).get.challengerIsOpen)

        val expired = open.copy(id = ChallengeId("claim003"), expiresAt = nowInstant.minusSeconds(1))
        waitFor(repo.insert(expired))
        assert(!waitFor(repo.claim(expired.setChallenger(None, Some("late")), None)))

        val direct = open.copy(
          id = ChallengeId("claim004"),
          open = None,
          challenger = Challenger.Registered(UserId("alice"), None),
          destUser = Some(Challenger.Registered(UserId("bob"), None))
        )
        waitFor(repo.insert(direct))
        val stale = direct.copy(destUser = None)
        assert(!accept(stale))
        val other: Challenger.Registered = Challenger.Registered(UserId("carol"), None)
        assert(waitFor(repo.retarget(direct, other)))
        assert(!waitFor(repo.retarget(direct, direct.destUser.get)))
        assert(!accept(direct))
        val current = waitFor(repo.byId(direct.id)).get
        assert(waitFor(repo.decline(current, DeclineReason.Generic)))
        assert(!waitFor(repo.cancel(current)))
        assert(!waitFor(repo.setSeenAgain(current.id)))
        assert(!accept(current))
        assert(!waitFor(games.exists(current.gameId)))

        val ready = stored.copy(id = ChallengeId("claim005"))
        waitFor(repo.insert(ready))
        val contenders = List.fill(8)(build(ready))
        val results = waitFor(scala.concurrent.Future.traverse(contenders)(repo.accept(ready, _, games)))
        assertEquals(results.count(identity), 1)
        val saved = waitFor(games.game(ready.gameId)).get
        assertEquals(contenders.map(ChallengeRepo.samePlayers(saved, _)), results)
        val lostReply = new lila.db.Transaction.CommitUnknown(new IllegalStateException("lost commit reply"))
        def recover(expected: Game, probe: Fu[Option[Game]]) =
          waitFor(ChallengeRepo.resolveCommit(lostReply, expected)(probe))
        assert(recover(saved, fuccess(Some(saved))))
        assert(!recover(build(ready), fuccess(Some(saved))))
        intercept[lila.db.Transaction.CommitUnknown](recover(saved, fuccess(None)))
        intercept[lila.db.Transaction.CommitUnknown](
          recover(saved, fufail(new IllegalStateException("read failed")))
        )
        assert(waitFor(repo.byId(ready.id)).get.accepted)
        assert(!waitFor(repo.cancel(ready)))
        assert(!waitFor(repo.retarget(ready, other)))
        assert(!waitFor(repo.setSeenAgain(ready.id)))

        val collision = stored.copy(id = ChallengeId("claim006"))
        waitFor(repo.insert(collision))
        val existing = build(collision)
        waitFor(games.insertDenormalized(existing))
        assert(scala.util.Try(accept(collision)).isFailure)
        assert(waitFor(repo.byId(collision.id)).get.active)
        assert(ChallengeRepo.samePlayers(waitFor(games.game(collision.gameId)).get, existing))
        val late = stored.copy(id = ChallengeId("claim007"), expiresAt = nowInstant.minusSeconds(1))
        waitFor(repo.insert(late))
        assert(!accept(late))
        assert(!waitFor(games.exists(late.gameId)))
        val delivery = direct.copy(id = ChallengeId("claim008"))
        waitFor(repo.insert(delivery))
        val started = scala.concurrent.Promise[Unit]()
        val delivered = scala.concurrent.Promise[Unit]()
        val result = ChallengeJoiner.finishAcceptance(repo.accept(delivery, build(delivery), games))(
          release = fail("committed reservation was released"),
          start =
            started.success(())
            delivered.future
        )
        waitFor(started.future)
        assert(!result.isCompleted)
        assert(!waitFor(repo.cancel(delivery)))
        assert(waitFor(games.exists(delivery.gameId)))
        assert(!accept(delivery))
        delivered.success(())
        assert(waitFor(result))
      finally waitFor(db.drop())
    finally
      waitFor(driver.close())
      waitFor(system.terminate())

  test("only a lost claim or a definite abort releases a rated reservation"):
    given Executor = scala.concurrent.ExecutionContext.global
    val participation = new lila.core.pool.PoolParticipation
    val users = List(UserId("alice"), UserId("bob"))
    val id = GameId("claim009")
    def reserve() = participation.reserveChallenge(users, id, nowMillis)
    def attempt(result: Fu[Boolean]) = Await.result(
      ChallengeJoiner.finishAcceptance(result)(
        release = participation.release(id, users),
        start = fail("failed acceptance started a game")
      ),
      5.seconds
    )
    assert(reserve())
    assert(!attempt(fuFalse))
    assert(reserve())
    intercept[IllegalStateException](attempt(fufail(new IllegalStateException("aborted"))))
    assert(reserve())
    intercept[lila.db.Transaction.CommitUnknown](
      attempt(fufail(new lila.db.Transaction.CommitUnknown(new IllegalStateException("unknown"))))
    )
    assert(!reserve())

  test("a stalled acceptance blocks only requests for the same invitation"):
    given Executor = scala.concurrent.ExecutionContext.global
    val system = org.apache.pekko.actor.ActorSystem("challenge-queue")
    given Scheduler = system.scheduler
    val entered = scala.concurrent.Promise[Unit]()
    val release = scala.concurrent.Promise[Unit]()
    try
      val queue = ChallengeApi.acceptQueue()
      val first = ChallengeId("queue001")
      val stalled = queue(first):
        entered.success(())
        release.future
      Await.result(entered.future, 5.seconds)
      val duplicate = queue(first)(fuTrue)
      assert(Await.result(queue(ChallengeId("queue002"))(fuTrue), 5.seconds))
      assert(!duplicate.isCompleted)
      release.success(())
      Await.result(stalled, 5.seconds)
      assert(Await.result(duplicate, 5.seconds))
    finally
      release.trySuccess(())
      Await.result(system.terminate(), 10.seconds)
