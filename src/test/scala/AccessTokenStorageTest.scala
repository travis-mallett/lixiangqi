package lila.oauth

import cats.mtl.Handle.*
import org.apache.pekko.actor.ActorSystem
import org.apache.pekko.stream.Materializer
import org.apache.pekko.stream.scaladsl.{ Sink, Source }
import play.api.Configuration
import reactivemongo.api.AsyncDriver
import scala.concurrent.{ Await, Future }
import scalalib.net.{ Bearer, UserAgent }

import lila.core.config.{ BaseUrl, CollName, Secret }
import lila.core.data.Url
import lila.db.dsl.{ *, given }
import lila.memo.{ CacheApi, CloudflareConfig, MemoConfig, PicfitConfig, SettingStore }

class AccessTokenStorageTest extends munit.FunSuite:
  private given system: ActorSystem = ActorSystem("issued-token-test")
  private given Executor = system.dispatcher
  private given Materializer = Materializer(system)
  private given Scheduler = system.scheduler
  private given play.api.Mode = play.api.Mode.Dev
  private given UserAgent = UserAgent("Fixture")
  private val owner = UserId("fixture")
  private given MyId = owner.into(MyId)
  private def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)
  override def afterAll(): Unit =
    waitFor(system.terminate())
    ()

  test("personal token display requires the owner and nonce, expires and has one winner even in development"):
    val display = TokenDisplay(CacheApi())
    val plain = Bearer.randomPersonal()
    val token = AccessToken(
      AccessToken.idFrom(plain),
      owner,
      nowInstant.some,
      "test".some,
      scopes = TokenScopes(Nil),
      clientOrigin = None,
      userAgent = None,
      expires = None
    )
    val issued = AccessToken.Created(token, plain)
    val nonce = display.remember(issued)
    assert(!nonce.contains(plain.value))
    assert(display.take(nonce)(using MyId("other")).isEmpty)
    assert(display.take("other").isEmpty)
    val reads = waitFor(Future.sequence(List.fill(12)(Future(display.take(nonce)))))
    assertEquals(reads.flatten.size, 1)
    assert(reads.flatten.head.plain == plain)
    assert(display.take(nonce).isEmpty)
    val old = token.copy(created = nowInstant.minusSeconds(6).some)
    assert(display.take(display.remember(AccessToken.Created(old, plain))).isEmpty)

  test(
    "all token issuers store only metadata, existing digests authenticate and scans revoke only the matched grant"
  ):
    val uri = sys.env.get("LIXIANGQI_IN_PLAY_TEST_URI")
    assume(uri.isDefined)
    val driver = AsyncDriver()
    val db = lila.db.Db(
      "token-test",
      uri.get.stripSuffix("/") + "/token_test_" +
        java.util.UUID.randomUUID().toString.replace("-", ""),
      driver
    )
    val coll = db(CollName("oauth2_access_token"))
    try
      val cache = CacheApi()
      val userColl = db(CollName("user4"))
      val users =
        lila.user.UserApi(lila.user.UserRepo(userColl), lila.user.UserPerfsRepo(db(CollName("perf"))), cache)
      waitFor(
        userColl.insert.one(
          $id(owner) ++ $doc(
            "username" -> "Fixture",
            "enabled" -> true,
            "createdAt" -> nowInstant,
            "count" -> $doc("game" -> 0, "rated" -> 0, "win" -> 0, "loss" -> 0, "draw" -> 0)
          )
        )
      )
      val user = waitFor(users.enabledById(owner)).get
      val endpoint = Url("https://example.test")
      val memo = MemoConfig(
        CollName("cache"),
        CollName("settings"),
        PicfitConfig(CollName("images"), endpoint, endpoint, Secret("unused")),
        CloudflareConfig("unused", Secret("unused"))
      )
      val env = Env(
        cache,
        users,
        SettingStore.Builder(db, memo),
        Configuration(
          "oauth.signedClients.mobile.secrets" -> Seq("fixture"),
          "oauth.signedClients.takex3.secrets" -> Seq("fixture")
        ),
        BaseUrl(endpoint.value),
        db
      )
      val api = env.tokenApi
      def auth(bearer: Bearer): Option[lila.core.misc.oauth.AccessTokenId] = waitFor:
        allow:
          env.server.auth(bearer, EndpointScopes(Nil), None).map(_.tokenId.some)
        .rescue: _ =>
          fuccess(none)
      def check(issued: AccessToken.Created): Unit =
        val id = issued.token.id
        val raw = waitFor(coll.byId[Bdoc](id)).get
        assert(!raw.contains("plain"))
        assert(!reactivemongo.api.bson.BSONDocument.pretty(raw).contains(issued.plain.value))
        val digest =
          java.security.MessageDigest.getInstance("SHA-256").digest(issued.plain.value.getBytes("UTF-8"))
        assert(id.value == java.util.HexFormat.of().formatHex(digest))
        assertEquals(auth(issued.plain), Some(id))
      val legacy = Bearer.randomPersonal()
      val legacyId = AccessToken.idFrom(legacy)
      waitFor(
        coll.insert.one(
          $id(legacyId) ++ $doc("userId" -> owner, "scopes" -> List("team:read"), "plain" -> legacy.value)
        )
      )
      val earlier = List.fill(32)(Bearer.randomPersonal())
      waitFor(
        coll.insert.many(
          earlier.map(t =>
            $id(AccessToken.idFrom(t)) ++ $doc("userId" -> owner, "scopes" -> List("team:read"))
          )
        )
      )
      assert(waitFor(api.listPersonal).exists(_.id == legacyId))
      waitFor(coll.update.one($id(legacyId), $unset("plain")))
      assertEquals(auth(legacy), Some(legacyId))
      val personal = waitFor(api.create(OAuthTokenForm.Data("personal", List("team:read")), false))
      assertEquals(personal.token.expires, None)
      val mobile = waitFor(api.createMobile(user))
      val kids = waitFor(api.createMobile(user, kids = true))
      assert(mobile.token.scopes.has(_.Mobile.Account))
      assert(kids.token.scopes.has(_.Kid.Enable))
      assert(!kids.token.scopes.has(_.Mobile.Account))
      val grant = waitFor(
        api.create(
          AccessTokenRequest.Granted(
            owner,
            TokenScopes(List(OAuthScope.Team.Read)),
            Protocol.RedirectUri.from("https://example.test/callback").toOption.get
          )
        )
      )
      def classroom() = waitFor(api.clasStudentToken("classroom", owner))
      def admin() = waitFor(
        api.adminChallengeTokens(OAuthTokenForm.AdminChallengeTokensData("event", "fixture"), user)
      )(owner)
      val timed = List(mobile, kids, grant, classroom(), classroom(), admin(), admin())
      assertEquals(timed.map(_.token.id).distinct.size, timed.size)
      timed.foreach(t => assert(t.token.expires.exists(_.isAfter(nowInstant))))
      (personal :: timed).foreach(check)
      assert(waitFor(api.test(earlier)).values.forall(_.isDefined))
      assertEquals(waitFor(api.guardStream(personal.plain, Source.single(42)).runWith(Sink.head)), 42)
      val scan =
        AccessTokenApi.GithubSecretScan(personal.plain, "fixture", "https://example.test/review", "fixture")
      assertEquals(waitFor(api.secretScanning(List(scan))).map(_._1.id), List(personal.token.id))
      assert(!waitFor(coll.exists($id(personal.token.id))))
      assertEquals(auth(personal.plain), None)
      assertEquals(auth(legacy), Some(legacyId))
      timed.foreach(t => assertEquals(auth(t.plain), Some(t.token.id)))

      assert(!waitFor(api.revokePersonal(mobile.token.id)))
      val removed = waitFor(api.create(OAuthTokenForm.Data("temporary", List("team:read")), false))
      assert(waitFor(api.revokePersonal(removed.token.id)))
      assert(!waitFor(api.revokePersonal(removed.token.id)))

      // Explicit account recovery clears all grants, including cached and non-expiring ones.
      val other = Bearer.randomPersonal()
      waitFor(
        coll.insert.one(
          $id(AccessToken.idFrom(other)) ++ $doc("userId" -> UserId("other"), "scopes" -> List("team:read"))
        )
      )
      waitFor(api.revokeAllByUser(owner))
      assert(!waitFor(coll.exists($doc("userId" -> owner))))
      assert(waitFor(coll.exists($id(AccessToken.idFrom(other)))))
      (legacy :: timed.map(_.plain)).foreach(t => assertEquals(auth(t), None))
    finally
      try waitFor(coll.db.drop())
      finally waitFor(driver.close())
