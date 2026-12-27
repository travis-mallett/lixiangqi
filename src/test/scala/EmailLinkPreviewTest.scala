package lila.security

import com.typesafe.config.ConfigFactory
import org.apache.pekko.actor.ActorSystem
import reactivemongo.api.AsyncDriver
import scala.concurrent.Await

import lila.core.config.{ CollName, RateLimit, RouteUrl, Secret }
import lila.core.data.Url
import lila.db.dsl.{ *, given }
import lila.mailer.Mailer
import lila.memo.{ CacheApi, CloudflareConfig, MemoConfig, PicfitConfig, SettingStore }
import lila.user.{ TotpToken, UserRepo }

class EmailLinkPreviewTest extends munit.FunSuite:
  test("repeated previews of issued signup, email change and reopen links leave the account unchanged"):
    val uri = sys.env.get("LIXIANGQI_IN_PLAY_TEST_URI")
    assume(uri.isDefined)
    val config = ConfigFactory.parseString("blocking-smtp-dispatcher = ${pekko.actor.default-dispatcher}")
    given system: ActorSystem =
      ActorSystem("email-preview", config.withFallback(ConfigFactory.load()).resolve())
    given Executor = system.dispatcher
    given Scheduler = system.scheduler
    given play.api.Mode = play.api.Mode.Test
    given RateLimit = RateLimit.No
    given lila.core.i18n.Translator = lila.i18n.Translator
    given play.api.i18n.Lang = lila.core.i18n.defaultLang
    def await[A](f: Fu[A]): A = Await.result(f, 30.seconds)
    val driver = AsyncDriver()
    val db = lila.db.Db(
      "email-preview",
      uri.get.stripSuffix("/") + "/email_preview_" + java.util.UUID.randomUUID().toString.replace("-", ""),
      driver
    )
    val users = UserRepo(db(CollName("user4")))
    try
      val first = EmailAddress("first@example.org")
      val next = EmailAddress("next@example.org")
      val user =
        await(users.create(UserName("example"), None, first, blind = false, mustConfirmEmail = true)).get
      val secret = Secret(java.util.Base64.getEncoder.encodeToString(Array.fill(32)(1.toByte)))
      val endpoint = Url("https://example.org")
      val memo = MemoConfig(
        CollName("cache"),
        CollName("settings"),
        PicfitConfig(CollName("images"), endpoint, endpoint, secret),
        CloudflareConfig("unused", secret)
      )
      val disabled = SettingStore.Builder(db, memo)[Boolean]("email", false, None)
      val smtp = Mailer.Smtp(true, "127.0.0.1", 1, false, "", "test@example.org", "")
      val mailer = Mailer(Mailer.Config(smtp, smtp), disabled, () => 0)
      val links = new java.util.concurrent.ConcurrentLinkedQueue[String]
      val url: RouteUrl = call =>
        links.add(call.url)
        Url(endpoint.value + call.url)
      def issued(path: String): String =
        val link = links.remove()
        assert(link.startsWith(path))
        lila.common.String.decodeUriPathSegment(link.stripPrefix(path)).get
      val verifier = TotpVerifier(users, CacheApi(), _ => ())
      val recovery = AccountRecovery(users, verifier, Authenticator(PasswordHasher(secret, 2), users))
      val signup = EmailConfirmMailer(users, mailer, url, secret)
      given Option[lila.core.net.ValidReferrer] = None
      await(signup.send(user, first))
      val signupToken = issued("/signup/confirm/")
      (1 to 2).foreach: _ =>
        assert(await(signup.dryTest(signupToken)).isInstanceOf[EmailConfirm.Result.NeedsConfirm])
        assert(await(users.mustConfirmEmail(user.id)))
      assert(await(signup.confirm(signupToken)).isInstanceOf[EmailConfirm.Result.JustConfirmed])
      val change = EmailChange(users, recovery, mailer, url, secret)
      await(change.send(user, next))
      val changeToken = issued("/account/email/confirm/")
      (1 to 2).foreach: _ =>
        assertEquals(await(change.preview(changeToken)).map(_.id), Some(user.id))
        assertEquals(await(users.email(user.id)), Some(first))
      await(change.confirm(changeToken, TotpToken("")))
      assertEquals(await(users.email(user.id)), Some(next))
      assertEquals(await(change.preview(changeToken)), None)
      await(users.coll.update.one($id(user.id), $set("enabled" -> false)))
      val reopen = Reopen(mailer, recovery, users, url, secret)
      await(reopen.send(user, next))
      val reopenToken = issued("/account/reopen/login/")
      (1 to 2).foreach: _ =>
        assertEquals(await(reopen.preview(reopenToken)).map(_.id), Some(user.id))
        assert(await(users.disabledById(user.id)).isDefined)
      await(reopen.confirm(reopenToken, TotpToken("")))
      assert(await(users.enabledById(user.id)).isDefined)
      assertEquals(await(reopen.preview(reopenToken)), None)
    finally
      try await(users.coll.db.drop())
      finally
        try await(driver.close())
        finally await(system.terminate())
