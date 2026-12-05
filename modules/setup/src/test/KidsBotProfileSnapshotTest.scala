package lila.setup

import scala.concurrent.Await
import reactivemongo.api.AsyncDriver
import play.api.libs.json.*

import lila.core.config.CollName
import lila.db.AsyncColl
import lila.db.dsl.*

class KidsBotProfileSnapshotTest extends munit.FunSuite:
  test("the profile counts every completed game and returns the latest fifty histories"):
    val uri = sys.env.get("LIXIANGQI_IN_PLAY_TEST_URI")
    assume(uri.isDefined)
    given Executor = scala.concurrent.ExecutionContext.global
    given Option[Me] = None
    def await[A](value: Fu[A]): A = Await.result(value, 30.seconds)
    val driver = AsyncDriver()
    try
      val db = await(
        driver
          .connect(uri.get)
          .flatMap(_.database("kids_profile_" + java.util.UUID.randomUUID().toString.replace("-", "")))
      )
      val coll = AsyncColl(CollName("games"), () => fuccess(db.collection[Coll]("games")))
      try
        val docs = (1 to 60).map: index =>
          val id = f"$index%08d"
          $doc(
            "_id" -> s"user/test:$id",
            "id" -> id,
            "at" -> id,
            "botId" -> "dou-dou",
            "finished" -> true,
            "result" -> (if index == 1 then "aborted" else if index == 2 then "loss" else "win"),
            "played" -> (index == 3),
            "challenge" -> (index == 4),
            "moves" -> List("a4a5")
          )
        await(coll(_.insert.many(docs)))
        val response = await(KidsBots(coll, null, null).profile("user/test"))
        val progress = (response \ "progress" \ "dou-dou").as[JsObject]
        assertEquals(
          progress,
          Json.obj(
            "games" -> 59,
            "wins" -> 58,
            "losses" -> 1,
            "draws" -> 0,
            "challengeWins" -> 1,
            "played" -> true
          )
        )
        val history = (response \ "history").as[List[JsObject]]
        assertEquals(history.size, 50)
        assertEquals((history.head \ "id").as[String], "00000060")
        assertEquals((history.last \ "id").as[String], "00000011")
        assertEquals((history.head \ "moves").as[List[String]], List("a4a5"))
        assertEquals(response.value("active"), JsNull)
      finally await(db.drop())
    finally await(driver.close())
