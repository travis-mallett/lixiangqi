package lila.user

import scala.concurrent.{ Await, Future }
import reactivemongo.api.AsyncDriver
import lila.db.dsl.{ *, given }

class SystemUserTest extends munit.FunSuite:
  if sys.env.contains("LIXIANGQI_EXTERNAL_LOGIN_TEST_URI") then
    test("system sender is provisioned concurrently without credentials or changes to existing data"):
      given Executor = scala.concurrent.ExecutionContext.global
      def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)
      val driver = new AsyncDriver()
      val connection = waitFor(driver.connect(sys.env("LIXIANGQI_EXTERNAL_LOGIN_TEST_URI")))
      val db = waitFor(
        connection.database("system_user_test_" + java.util.UUID.randomUUID().toString.replace("-", ""))
      )
      val coll = db.collection[Coll]("user4")
      val users = UserRepo(coll)
      try
        waitFor(Future.sequence(List.fill(8)(UserRepo(coll).ensureSystemUser())))
        val sender = waitFor(users.byId(UserId.lichess)).get
        assertEquals(sender.id, UserId.lichess)
        assertEquals(sender.username, UserName.lichess)
        assert(sender.enabled.yes)
        assert(!sender.hasEmail)
        assertEquals(sender.roles, Nil)
        val stored = waitFor(coll.byId[Bdoc](sender.id)).get
        List("bpass", "salt", "email", "externalLogins", "totp").foreach: field =>
          assert(!stored.contains(field), field)
        assertEquals(waitFor(coll.countSel($id(sender.id))), 1)

        // A later deployment must preserve all pre-existing account fields, including closed status.
        waitFor(coll.update.one($id(sender.id), $set("enabled" -> false, "marker" -> "preserve")))
        val before = waitFor(coll.byId[Bdoc](sender.id)).get
        waitFor(users.ensureSystemUser())
        waitFor(users.ensureSystemUser())
        assertEquals(waitFor(coll.byId[Bdoc](sender.id)).get, before)
      finally
        waitFor(db.drop())
        waitFor(driver.close())
