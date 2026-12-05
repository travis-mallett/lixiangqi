package lila.oauth

import org.apache.pekko.actor.ActorSystem
import org.apache.pekko.stream.Materializer
import reactivemongo.api.AsyncDriver
import scala.concurrent.Await
import scalalib.net.Bearer

import lila.db.dsl.{ *, given }

class MobileGrantRevocationTest extends munit.FunSuite:
  test("credential changes keep the initiating grant and isolate unrelated users and clients"):
    val uri = sys.env.get("LIXIANGQI_IN_PLAY_TEST_URI")
    assume(uri.isDefined)
    given system: ActorSystem = ActorSystem("mobile-grants")
    given Executor = system.dispatcher
    given Materializer = Materializer(system)
    given Scheduler = system.scheduler
    given play.api.Mode = play.api.Mode.Test
    def await[A](f: Fu[A]) = Await.result(f, 30.seconds)
    val driver = AsyncDriver()
    try
      val db = await(
        driver
          .connect(uri.get)
          .flatMap(_.database("grant_policy_" + java.util.UUID.randomUUID().toString.replace("-", "")))
      )
      try
        val cache = lila.memo.CacheApi()
        val users = lila.user.UserApi(
          lila.user.UserRepo(db.collection[Coll]("user")),
          lila.user.UserPerfsRepo(db.collection[Coll]("perf")),
          cache
        )
        val coll = db.collection[Coll]("token")
        val api = AccessTokenApi(coll, cache, users)
        val owner = UserId("fixture")
        def seed(name: String, user: UserId, origin: Option[String]) =
          val token = Bearer(name)
          await(
            coll.insert.one(
              $doc(
                "_id" -> AccessToken.idFrom(token),
                "userId" -> user,
                "scopes" -> List("mobile:play"),
                "clientOrigin" -> origin
              )
            )
          )
          assert(await(api.get(token)).isDefined)
          token
        val current = seed("current", owner, Some("com.lixiangqi.mobile://"))
        val adult = seed("adult", owner, Some("org.lixiangqi.mobile://"))
        val kids = seed("kids", owner, Some("org.lixiangqi.kids://"))
        val independent = seed("third-party", owner, Some("https://example.test"))
        val personal = seed("personal", owner, None)
        val other = seed("other", UserId("different"), Some("org.lixiangqi.kids://"))
        await(api.revokeOtherMobileGrants(owner, Some(AccessToken.idFromPresented(Bearer("current:sig")))))
        List(adult, kids).foreach(t => assert(await(api.get(t)).isEmpty))
        List(current, other, independent, personal).foreach(t => assert(await(api.get(t)).isDefined))
        await(api.revokeOtherMobileGrants(owner, None))
        assert(await(api.get(current)).isEmpty)
        List(other, independent, personal).foreach(t => assert(await(api.get(t)).isDefined))
      finally await(db.drop())
    finally
      try await(driver.close())
      finally await(system.terminate())
