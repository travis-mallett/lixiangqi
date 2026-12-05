package lila.puzzle

import scala.concurrent.Await
import reactivemongo.api.AsyncDriver

import lila.db.dsl.*

class LotusBatchTest extends munit.FunSuite:
  test("all authored lines in a Lotus puzzle must be exactly one move"):
    val uri = sys.env.get("LIXIANGQI_PUZZLE_ATTEMPT_TEST_URI")
    assume(uri.isDefined)
    given Executor = scala.concurrent.ExecutionContext.global
    def await[A](value: Fu[A]): A = Await.result(value, 30.seconds)
    val driver = AsyncDriver()
    try
      val db = await(
        driver
          .connect(uri.get)
          .flatMap(_.database("lotus_batch_" + java.util.UUID.randomUUID().toString.replace("-", "")))
      )
      val coll = db.collection[Coll]("puzzles")
      def candidate(id: String, lines: List[List[String]]) =
        $doc(
          "_id" -> id,
          "themes" -> List("doubleCannons"),
          "playback" -> $doc("objective" -> "mate", "solutions" -> lines)
        )
      try
        await(
          coll.insert.many(
            List(
              candidate("valid", List(List("a4a5"), List("c4c5"))),
              candidate("mixed", List(List("a4a5"), List("c4c5", "c7c6"))),
              candidate("empty", List(List("a4a5"), Nil)),
              candidate("none", Nil)
            )
          )
        )
        val found = await(coll.find(PuzzleBatch.lotusSelector).cursor[Bdoc]().listAll())
        assertEquals(found.flatMap(_.getAsOpt[String]("_id")), List("valid"))
      finally await(db.drop())
    finally await(driver.close())
