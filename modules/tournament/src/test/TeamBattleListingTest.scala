package lila.tournament

import scala.concurrent.Await
import reactivemongo.api.AsyncDriver

import lila.core.config.CollName
import lila.db.dsl.{ *, given }

final class TeamBattleListingTest extends munit.FunSuite:
  test("battle listings retain only featured teams that still participate"):
    val uri = sys.env.get("LIXIANGQI_IN_PLAY_TEST_URI")
    assume(uri.isDefined)
    given Executor = scala.concurrent.ExecutionContext.global
    def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)
    val driver = new AsyncDriver()
    try
      val conn = waitFor(driver.connect(uri.get))
      val db = waitFor(conn.database("battle_test_" + java.util.UUID.randomUUID().toString.replace("-", "")))
      try
        val coll = db.collection[Coll]("tournament2")
        val repo = TournamentRepo(coll, CollName("tournament_player"))
        val id = TourId("battle01")
        val keep = TeamId("keep")
        val remove = TeamId("remove")
        val invite = TeamId("invite")
        waitFor(coll.insert.one($id(id)))
        waitFor(repo.setForTeam(id, keep))
        assert(waitFor(repo.isForTeam(id, keep)))
        waitFor(repo.setTeamBattle(id, TeamBattle(Set(keep, remove), 5)))
        waitFor(repo.setForTeam(id, remove))
        assert(waitFor(repo.isForTeam(id, remove)))
        val edited = TeamBattle(Set(keep, invite), 4)
        waitFor(repo.setTeamBattle(id, edited))
        assertEquals(waitFor(repo.teamBattleOf(id)), Some(edited))
        assert(waitFor(repo.isForTeam(id, keep)))
        assert(!waitFor(repo.isForTeam(id, remove)))
        assert(!waitFor(repo.isForTeam(id, invite)))
        waitFor(repo.setForTeam(id, remove))
        assert(!waitFor(repo.isForTeam(id, remove)))
        waitFor(repo.setForTeam(id, invite))
        assert(waitFor(repo.isForTeam(id, invite)))
      finally waitFor(db.drop())
    finally waitFor(driver.close())
