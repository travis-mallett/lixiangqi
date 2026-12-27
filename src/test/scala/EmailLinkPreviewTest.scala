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
import lila.user.TotpSecret.{ decode, totp }

class EmailLinkPreviewTest extends munit.FunSuite:
  test("signup, reset, email change and reopen links support previews and a single confirmed action"):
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
      val transition = StringToken.Transition.closed
      def assertStored(field: String, link: String): Unit =
        val stored = await(users.coll.primitiveOne[String]($id(user.id), field))
        assertEquals(stored, Some(lila.common.CryptoHash.sha256(link)))
      val signup = EmailConfirmMailer(users, mailer, url, secret, transition)
      given Option[lila.core.net.ValidReferrer] = None
      await(signup.send(user, first))
      val signupToken = issued("/signup/confirm/")
      (1 to 2).foreach: _ =>
        assert(await(signup.dryTest(signupToken)).isInstanceOf[EmailConfirm.Result.NeedsConfirm])
        assert(await(users.mustConfirmEmail(user.id)))
      assert(await(signup.confirm(signupToken)).isInstanceOf[EmailConfirm.Result.JustConfirmed])
      assert(await(signup.confirm(signupToken)).isInstanceOf[EmailConfirm.Result.AlreadyConfirmed])

      val reset = PasswordReset(mailer, users, url, secret, transition)
      await(reset.send(user, first, PasswordReset.Origin.Takex3))
      val previousReset = issued("/password/reset/takex3/confirm/")
      assert(await(reset.preview(previousReset)).isDefined)
      await(reset.send(user, first))
      val resetToken = issued("/password/reset/confirm/")
      assertStored("resetLink", resetToken)
      assertEquals(await(reset.preview(previousReset)), None)
      (1 to 2).foreach: _ =>
        assertEquals(await(reset.preview(resetToken)).map(_._1.id), Some(user.id))
        assertStored("resetLink", resetToken)
      val (active, proof) = await(reset.preview(resetToken)).get
      assertEquals(
        await(
          recovery.reset(active, lila.core.security.ClearPassword("fixture password"), TotpToken(""), proof)
        ),
        AccountRecovery.Result.Confirmed(active)
      )
      assertEquals(await(reset.preview(resetToken)), None)

      val change = EmailChange(users, recovery, mailer, url, secret, transition)
      await(change.send(user, next))
      val previousChange = issued("/account/email/confirm/")
      await(change.send(user, next))
      val changeToken = issued("/account/email/confirm/")
      assertNotEquals(previousChange, changeToken)
      assertStored("changeLink", changeToken)
      assertEquals(await(change.preview(previousChange)), None)
      assertEquals(await(change.confirm(previousChange, TotpToken(""))), AccountRecovery.Result.Expired)
      (1 to 2).foreach: _ =>
        assertEquals(await(change.preview(changeToken)).map(_.id), Some(user.id))
        assertEquals(await(users.email(user.id)), Some(first))
      await(change.confirm(changeToken, TotpToken("")))
      assertEquals(await(users.email(user.id)), Some(next))
      assertEquals(await(change.preview(changeToken)), None)
      await(users.coll.update.one($id(user.id), $set("enabled" -> false)))
      val reopen = Reopen(mailer, recovery, users, url, secret, transition)
      await(reopen.send(user, next))
      val previousReopen = issued("/account/reopen/login/")
      await(reopen.send(user, next))
      val reopenToken = issued("/account/reopen/login/")
      assertNotEquals(previousReopen, reopenToken)
      assertStored("reopenLink", reopenToken)
      assertEquals(await(reopen.preview(previousReopen)), None)
      assertEquals(await(reopen.confirm(previousReopen, TotpToken(""))), AccountRecovery.Result.Expired)
      (1 to 2).foreach: _ =>
        assertEquals(await(reopen.preview(reopenToken)).map(_.id), Some(user.id))
        assert(await(users.disabledById(user.id)).isDefined)
      await(reopen.confirm(reopenToken, TotpToken("")))
      assert(await(users.enabledById(user.id)).isDefined)
      assertEquals(await(reopen.preview(reopenToken)), None)

      def disabledResetForms(codes: List[String]): Unit =
        val active = await(users.enabledById(user.id)).get
        await(users.disable(active, keepEmail = true, forever = false))
        val closed = await(users.disabledById(user.id)).get
        val before = await(users.getPasswordHash(user.id))
        List(
          PasswordReset.Origin.Lichess -> "/password/reset/confirm/",
          PasswordReset.Origin.Takex3 -> "/password/reset/takex3/confirm/"
        ).zipWithIndex.foreach:
          case ((origin, path), index) =>
            await(reset.send(closed, next, origin))
            val token = issued(path)
            (1 to 2).foreach: _ =>
              assertEquals(await(reset.preview(token)).map(_._1.id), Some(user.id))
              assertStored("resetLink", token)
            val (candidate, proof) = await(reset.preview(token)).get
            assert(candidate.enabled.no)
            assertEquals(candidate.totpSecret.isDefined, codes.nonEmpty)
            if codes.nonEmpty then
              assertEquals(
                await(recovery.appeal(candidate, Some(TotpToken("invalid")), proof)),
                AccountRecovery.Result.Challenge(true)
              )
              assertStored("resetLink", token)
            val submitted = TotpToken(codes.lift(index).getOrElse(""))
            assertEquals(
              await(recovery.appeal(candidate, Some(submitted), proof)),
              AccountRecovery.Result.Confirmed(candidate)
            )
            assertEquals(await(reset.preview(token)), None)
            assert(await(users.disabledById(user.id)).isDefined)
            assertEquals(await(users.getPasswordHash(user.id)), before)
        assert(await(users.reopen(user.id, byModerator = false)))

      disabledResetForms(Nil)
      val enrollment = verifier.issue(user.id, "test-browser")
      val period = System.currentTimeMillis / 30000
      val code = decode(enrollment).totp(period)
      val data = SecurityForm.TwoFactor(enrollment, "", code)
      disabledResetForms(await(verifier.setup(user.id, "test-browser", data)).get)
    finally
      try await(users.coll.db.drop())
      finally
        try await(driver.close())
        finally await(system.terminate())
