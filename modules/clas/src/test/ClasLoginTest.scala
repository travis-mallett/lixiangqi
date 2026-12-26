package lila.clas

import scala.concurrent.Await
import reactivemongo.api.AsyncDriver
import play.api.mvc.{ DefaultCookieHeaderEncoding, Flash, LegacyFlashCookieBaker }
import lila.core.config.{ CollName, RateLimit }
import lila.core.id.ClasId
import lila.core.net.IpAddress
import lila.core.security.{ ClearPassword, HashedPassword }
import lila.db.dsl.{ *, given }

class ClasLoginTest extends munit.FunSuite:
  import BsonHandlers.given
  private given Executor = scala.concurrent.ExecutionContext.global
  private def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)

  private def fixture(run: (ClasColls, lila.user.UserRepo, Me, User) => Unit): Unit =
    val uri = sys.env.get("LIXIANGQI_EXTERNAL_LOGIN_TEST_URI")
    assume(uri.isDefined)
    val driver = new AsyncDriver()
    val db = lila.db.Db(
      "clas-login",
      uri.get.stripSuffix("/") + "/clas_login_" +
        java.util.UUID.randomUUID().toString.replace("-", ""),
      driver
    )
    val colls = ClasColls(db)
    val users = lila.user.UserRepo(db(CollName("user4")))
    def create(name: String) = waitFor(
      users.create(
        UserName(name),
        Some(HashedPassword(Array.fill(39)(1.toByte))),
        EmailAddress(s"$name@example.org"),
        false,
        false
      )
    ).get
    try run(colls, users, Me(create("teacher")), create("student"))
    finally
      waitFor(colls.clas.db.drop())
      waitFor(driver.close())

  test("a school can sign in together and only rejected codes spend failure credits"):
    val limit = ClasLoginLimit(using RateLimit.Yes)
    val ip = IpAddress.unchecked("192.0.2.1")
    def attempt(valid: Boolean, address: IpAddress = ip) = waitFor:
      limit(address, fuccess("limited")): reject =>
        if valid then fuccess("ok")
        else
          reject()
          fuccess("invalid")
    (1 to 40).foreach(_ => assertEquals(attempt(true), "ok"))
    (1 to 15).foreach(_ => assertEquals(attempt(false), "invalid"))
    assertEquals(attempt(false), "limited")
    assertEquals(attempt(true, IpAddress.unchecked("192.0.2.2")), "ok")

  test("sheets are globally unique, expiring and atomically consumed"):
    fixture: (colls, users, teacher, user) =>
      given Me = teacher
      val c = Clas.make(teacher, "Alpha", "")
      val other = Clas.make(teacher, "Beta", "")
      val seat = Student.make(user, c, teacher.userId, Student.RealName("Student"), managed = true)
      waitFor(colls.clas.insert.one(c))
      waitFor(colls.student.insert.one(seat))
      val api = ClasLoginApi(colls, users)
      waitFor(api.indexes)
      waitFor(ClasLoginApi(colls, users).indexes)
      val indexes = waitFor(colls.login.indexesManager.list())
      assert(
        indexes.exists(i => i.key.head._1 == "created.at" && i.expireAfterSeconds.contains(900))
      )
      assert(indexes.exists(i => i.key.head._1 == "codes.code" && i.unique))
      waitFor(api.create(c, Nil))
      waitFor(api.create(other, Nil))
      val login = waitFor(api.create(c, List(seat)))
      val code = login.codes.head.code
      assertEquals(code.length, 10)
      assert(
        waitFor(
          colls.login.update
            .one($id(other.id), login.copy(id = other.id))
            .map(_ => false)
            .recover(lila.db.recoverDuplicateKey(_ => true))
        )
      )
      assertEquals(waitFor(api.login(code.take(5))), None)
      val formatted = " " + code.take(5).toUpperCase(java.util.Locale.ROOT) + "- " + code.drop(5)
      val answers = waitFor(Future.sequence(List.fill(20)(api.login(formatted))))
      assertEquals(answers.flatten, List(user -> c.id))
      assertEquals(waitFor(api.get(c.id)).get.codes, Nil)
      val expired = waitFor(api.create(c, List(seat)))
      waitFor(colls.login.update.one($id(c.id), $set("created.at" -> nowInstant.minusMinutes(15))))
      assertEquals(waitFor(api.get(c.id)), None)
      assertEquals(waitFor(api.login(expired.codes.head.code)), None)

  test("membership, reset, role and second factor changes take effect before the sheet expires"):
    fixture: (colls, users, teacher, user) =>
      given Me = teacher
      val c = Clas.make(teacher, "Alpha", "")
      val s = Student.make(user, c, teacher.userId, Student.RealName("Student"), managed = true)
      waitFor(colls.clas.insert.one(c))
      waitFor(colls.student.insert.one(s))
      val api = ClasLoginApi(colls, users)
      def issue() = waitFor(api.create(c, List(s))).codes.head.code
      val reset = issue()
      waitFor(api.revoke(user.id))
      assertEquals(waitFor(api.login(reset)), None)
      val moved = issue()
      waitFor(api.revoke(c.id, List(user.id)))
      assertEquals(waitFor(api.login(moved)), None)
      val released = issue()
      waitFor(colls.student.update.one($id(s.id), $set("managed" -> false)))
      assertEquals(waitFor(api.login(released)), None)
      waitFor(colls.student.update.one($id(s.id), $set("managed" -> true, "archived" -> s.created)))
      assertEquals(waitFor(api.login(issue())), None)
      waitFor(colls.student.update.one($id(s.id), $unset("archived")))
      waitFor(users.setRoles(user.id, List(lila.core.perm.Permission.Admin.dbKey)))
      assertEquals(waitFor(api.login(issue())), None)
      waitFor(users.setRoles(user.id, Nil))
      waitFor(users.setupTwoFactor(user.id, lila.core.user.TotpSecret(Array.fill(20)(1.toByte)), 1L, Nil))
      assertEquals(waitFor(api.login(issue())), None)
      waitFor(users.disableTwoFactor(user.id))
      assert(waitFor(api.login(issue())).isDefined)

  test("the flash cookie carries only an opaque receipt for a single matching view"):
    fixture: (_, _, teacher, user) =>
      val system = org.apache.pekko.actor.ActorSystem("student-credentials")
      given Scheduler = system.scheduler
      given play.api.Mode = play.api.Mode.Test
      given MyId = teacher.myId
      try
        val credentials = StudentCredentials(lila.memo.CacheApi())
        val c = Clas.make(teacher, "Alpha", "")
        val s = Student.make(user, c, teacher.userId, Student.RealName("Student"), managed = true)
        val entry = Student.WithPassword(s, ClearPassword("examplePassword"))
        val baker = LegacyFlashCookieBaker()
        val headers = DefaultCookieHeaderEncoding(play.api.http.CookiesConfiguration())
        import credentials.View.*
        List(Single, Many, Reset(user.id)).foreach: view =>
          val flash = credentials.remember(c.id, view, List(entry))
          val cookie = baker.encodeAsCookie(Flash(Map(flash)))
          val header = headers.encodeSetCookieHeader(Seq(cookie))
          assert(
            header.contains("PLAY_FLASH=") && !header.contains(entry.password.value) && !header.contains(
              "student"
            )
          )
          val nonce = baker.decodeFromCookie(Some(cookie)).get("receipt")
          assertEquals(nonce.map(_.length), Some(32))
          assertEquals(credentials.take(ClasId("another1"), view, nonce), Nil)
          assertEquals(credentials.take(c.id, view, nonce)(using Me(user).myId), Nil)
          assertEquals(credentials.take(c.id, Reset(teacher.userId), nonce), Nil)
          val reads = waitFor(Future.sequence(List.fill(10)(Future(credentials.take(c.id, view, nonce)))))
          assertEquals(reads.flatten, List(entry))
          assertEquals(credentials.take(c.id, view, nonce), Nil)
      finally waitFor(system.terminate())

  test("only active classes count towards the quota and only the recipient can respond"):
    fixture: (colls, _, teacher, user) =>
      given Me = teacher
      val c = Clas.make(teacher, "Alpha", "")
      waitFor(colls.ensureTeacherInviteIndex())
      val invite = ClasInvite.make(c, user, Student.RealName("Student"))
      assertEquals(invite.id.value.length, 16)
      val proposed = ClasForm.ClasData(c.name, c.desc, s"${teacher.userId}\n${user.id}", false)
      assertEquals(proposed.update(c).teachers, c.teachers)
      waitFor(colls.clas.insert.one(c.copy(teacherInvites = Some(List(invite)))))
      assertEquals(waitFor(colls.teacherInvite(invite.id, teacher.userId)), None)
      assertEquals(waitFor(colls.acceptTeacher(invite, teacher.userId)), None)
      assert(waitFor(colls.acceptTeacher(invite, user.id)).exists(_.teachers.contains(user.id)))
      assertEquals(waitFor(colls.acceptTeacher(invite, user.id)), None)
      val studentInvite = ClasInvite.make(c, user, Student.RealName("Student"))
      waitFor(colls.invite.insert.one(studentInvite))
      assertEquals(waitFor(colls.decline(studentInvite.id, teacher.userId)), None)
      assert(waitFor(colls.decline(studentInvite.id, user.id)).isDefined)
      assertEquals(
        waitFor(colls.invite.one[ClasInvite]($id(studentInvite.id))).flatMap(_.accepted),
        Some(false)
      )
      (1 until Clas.maxActive).foreach: n =>
        waitFor(colls.clas.insert.one(Clas.make(teacher, s"Class $n", "")))
      assertEquals(waitFor(colls.countOf(teacher.userId, true)), Clas.maxActive)
      waitFor(colls.clas.update.one($id(c.id), $set("archived" -> c.created)))
      assertEquals(waitFor(colls.countOf(teacher.userId, true)), Clas.maxActive - 1)
      assertEquals(waitFor(colls.countOf(teacher.userId, false)), Clas.maxActive)
