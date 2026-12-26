package lila.clas

import scala.concurrent.Await
import reactivemongo.api.AsyncDriver

import lila.db.dsl.{ *, given }

class ClassRelationshipTest extends munit.FunSuite:
  test("only active enrollment with this teacher permits a classroom name lookup"):
    val uri = sys.env.get("LIXIANGQI_EXTERNAL_LOGIN_TEST_URI")
    assume(uri.isDefined)
    given Executor = scala.concurrent.ExecutionContext.global
    def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)
    val driver = new AsyncDriver()
    val name = "class_name_test_" + java.util.UUID.randomUUID().toString.replace("-", "")
    val db = lila.db.Db("class-name", uri.get.stripSuffix("/") + "/" + name, driver)
    val colls = ClasColls(db)
    val teacher = UserId("teacher")
    val student = UserId("student")
    val other = UserId("other")
    try
      waitFor(colls.clas.insert.one($id("first") ++ $doc("teachers" -> List(teacher))))
      waitFor(colls.clas.insert.one($id("second") ++ $doc("teachers" -> List(other))))
      waitFor(colls.student.insert.one($id("seat") ++ $doc("userId" -> student, "clasId" -> "first")))
      assert(waitFor(colls.isTeacherOf(teacher, student)))
      assert(!waitFor(colls.isTeacherOf(other, student)))
      assert(!waitFor(colls.isTeacherOf(teacher, other)))
      waitFor(colls.student.update.one($id("seat"), $set("archived" -> nowInstant)))
      assert(!waitFor(colls.isTeacherOf(teacher, student)))
      waitFor(colls.student.update.one($id("seat"), $unset("archived")))
      waitFor(colls.clas.update.one($id("first"), $set("archived" -> nowInstant)))
      assert(!waitFor(colls.isTeacherOf(teacher, student)))
    finally
      waitFor(colls.clas.db.drop())
      waitFor(driver.close())
