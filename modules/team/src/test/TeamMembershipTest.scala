package lila.team

import scala.concurrent.{ Await, Future }
import reactivemongo.api.AsyncDriver

import lila.db.dsl.{ *, given }

final class TeamMembershipTest extends munit.FunSuite:

  test("roster visibility survives creation and storage independently of admission and forum access"):
    import lila.core.team.Access
    import BSONHandlers.given
    for
      request <- List(true, false)
      hidden <- List(true, false)
    do
      val (key, mapping) = TeamForm.Fields.hideMembers
      val values = if hidden then Map(key -> "true") else Map.empty[String, String]
      val setup = TeamSetup(
        name = "Practice",
        password = Option.unless(request)("entry"),
        intro = None,
        description = Markdown("Welcome to the practice team for new players."),
        descPrivate = None,
        request = request,
        chat = Access.Members,
        forum = Access.None,
        hideMembers = mapping.withPrefix(key).bind(values).toOption.get,
        flair = None,
        gameId = GameId("abcdefgh"),
        move = "a3 e3"
      )
      val team = setup.toTeam(TeamId("practice"), UserId("owner"))
      val saved = summon[reactivemongo.api.bson.BSONDocumentHandler[Team]].readTry(bsonWriteDoc(team)).get
      assertEquals(saved.publicMembers, !hidden)
      assertEquals(saved.open, !request)
      assertEquals(saved.forum, Access.None)

  test("account closure uses actual memberships and counts each departure once"):
    val uri = sys.env.get("LIXIANGQI_IN_PLAY_TEST_URI")
    assume(uri.isDefined)
    given Executor = scala.concurrent.ExecutionContext.global
    def await[A](future: Fu[A]): A = Await.result(future, 45.seconds)
    val driver = AsyncDriver()
    try
      val db = await(
        driver
          .connect(uri.get)
          .flatMap(_.database("team_closure_" + java.util.UUID.randomUUID().toString.replace("-", "")))
      )
      try
        val members = new TeamMemberRepo(db.collection[Coll]("team_member"))
        val teams = new TeamRepo(db.collection[Coll]("team"))
        val alice = UserId("alice")
        val bob = UserId("bob")
        val first = TeamId("first")
        val second = TeamId("second")
        def create(id: TeamId, enabled: Boolean, created: Instant) =
          await(
            teams.coll.insert.one(
              $doc("_id" -> id, "enabled" -> enabled, "createdAt" -> created, "createdBy" -> alice)
            )
          )
        create(first, true, nowInstant.minusDays(3))
        create(second, false, nowInstant)
        val both = List(first, second)
        assertEquals(await(teams.filterHideMembers(both)), Set.empty[TeamId])
        await(teams.coll.updateField($id(second), "hideMembers", true))
        assertEquals(await(teams.filterHideMembers(both)), Set(second))
        await(teams.coll.updateField($id(second), "hideMembers", false))
        assertEquals(await(teams.filterHideMembers(both)), Set.empty[TeamId])

        assert(await(members.add(first, alice)))
        assert(await(members.add(second, alice)))
        assert(await(members.add(first, bob)))
        assert(await(members.add(second, bob)))
        assertEquals(await(teams.newlyCreatedBy(alice)), List(second))
        assertEquals(await(teams.newlyCreatedBy(bob)), Nil)
        assertEquals(await(members.teamIdsByUser(alice)).toSet, Set(first, second))

        val removals = await(Future.sequence(List.fill(2)(members.remove(first, alice))))
        assertEquals(removals.count(identity), 1)
        assertEquals(await(members.countByTeam(first)), 1)
        assertEquals(await(members.teamIdsByUser(alice)), List(second))
        assert(!await(teams.remove(first, Some(alice))))
        assert(!await(teams.remove(second, Some(bob))))
        assert(await(teams.remove(second, Some(alice))))
        assertEquals(await(teams.filterHideMembers(both)), Set(second))
        assert(!await(teams.remove(second, Some(alice))))
        assertEquals(await(members.removeByTeam(second)).toSet, Set(alice, bob))
        assertEquals(await(members.teamIdsByUser(alice)), Nil)
        assertEquals(await(members.teamIdsByUser(bob)), List(first))
        assert(!await(members.remove(second, alice)))
      finally await(db.drop())
    finally await(driver.close())
