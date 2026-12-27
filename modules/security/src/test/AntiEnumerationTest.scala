package lila.security

import play.api.libs.typedmap.TypedMap
import play.api.mvc.{ Headers, Session }
import play.api.mvc.request.{ Cell, RemoteConnection, RequestAttrKey, RequestFactory, RequestTarget }
import scala.concurrent.{ Await, Promise }

import lila.core.config.{ RateLimit, Secret }
import lila.core.net.IpAddress
import lila.core.security.{ ClearPassword, HashedPassword }
import lila.core.user.{ Count, KidMode, Plan, TotpSecret, UserEnabled }
import lila.user.{ AuthData, TotpToken }

class AntiEnumerationTest extends munit.FunSuite:
  private given Executor = scala.concurrent.ExecutionContext.parasitic
  private given RateLimit = RateLimit.Yes
  private def waitFor[A](result: Fu[A]): A = Await.result(result, 5.seconds)
  private val alice = User(
    id = UserId("alice"),
    username = UserName("Alice"),
    count = Count(0, 0, 0, 0, 0),
    enabled = UserEnabled.Yes,
    roles = Nil,
    playTime = None,
    createdAt = java.time.Instant.EPOCH,
    seenAt = None,
    kid = KidMode.No,
    lang = None,
    plan = Plan(0, active = false, lifetime = false, since = None),
    hasEmail = true
  )
  private val stored = EmailAddress("A.Lice@gmail.com")
  private val submitted = EmailAddress("alice@gmail.com")
  private val ip = IpAddress.unchecked("192.0.2.33")
  private val secret = Secret(java.util.Base64.getEncoder.encodeToString(Array.fill(32)(1.toByte)))

  test("check the password before revealing a network requirement or an enrolled factor"):
    import LoginCandidate.Result.*
    var checks = 0
    val account = LoginCandidate(
      alice,
      p =>
        checks += 1
        p.value == "correct"
      ,
      isBlanked = false,
      must2fa = true
    )
    def attempt(candidate: LoginCandidate, password: String) =
      waitFor(candidate.authenticate(PasswordAndToken(ClearPassword(password), None), null))
    assertEquals(attempt(account, "wrong"), InvalidUsernameOrPassword)
    assertEquals(attempt(account, "correct"), Must2fa)
    assertEquals(attempt(account.copy(must2fa = false), "correct"), Success(alice))
    val enrolled = account.copy(user = alice.copy(totpSecret = Some(TotpSecret(Array.fill(20)(1.toByte)))))
    assertEquals(attempt(enrolled, "wrong"), InvalidUsernameOrPassword)
    assertEquals(attempt(enrolled, "correct"), MissingTotpToken)
    assertEquals(attempt(account.copy(isBlanked = true), "correct"), InvalidUsernameOrPassword)
    assertEquals(checks, 6)

  test("missing and passwordless accounts reject the same credentials as an incorrect password"):
    var hashes = 0
    val hasher = PasswordHasher(
      secret,
      2,
      hashTimer = hash =>
        hashes += 1
        hash
    )
    val auth = Authenticator(hasher, null)
    assertEquals(hashes, 1) // Prepare the comparison credential once at startup.
    val credentials = PasswordAndToken(ClearPassword("incorrect"), None)
    val blank = AuthData(alice.id, bpass = HashedPassword(Array.emptyByteArray))
    val known = AuthData(alice.id, bpass = auth.passEnc(ClearPassword("correct")))
    val candidates = List(
      None,
      Some(LoginCandidate(alice, auth.compare(blank, _), isBlanked = true, must2fa = true)),
      Some(LoginCandidate(alice, auth.compare(known, _), isBlanked = false, must2fa = true))
    )
    candidates.foreach: candidate =>
      val before = hashes
      assertEquals(
        waitFor(auth.authenticateLogin(candidate, credentials, null)),
        LoginCandidate.Result.InvalidUsernameOrPassword
      )
      assertEquals(hashes - before, 1) // Each attempt performs exactly one BCrypt computation.

  test("reset confirmation uses only the submitted address and is independent of delivery"):
    val recovery = AccountRecovery(null, null, null)
    val lookup = Promise[Option[(User, EmailAddress)]]()
    val delivered = Promise[EmailAddress]()
    val seen = recovery.resets(submitted, ip, fufail("unexpected limit"))(_.value)(lookup.future): (_, to) =>
      delivered.success(to)
      funit
    assertEquals(waitFor(seen), submitted.value)
    assertEquals(routes.Auth.passwordResetSent.url, "/password/reset/sent")
    assertEquals(routes.Auth.passwordResetSentTakex3.url, "/password/reset/takex3/sent")
    lookup.success(Some(alice -> stored))
    assertEquals(waitFor(delivered.future), stored)

  test("link requests apply the same limits before looking up present or absent accounts"):
    List(None, Some(alice -> stored)).foreach: found =>
      val recovery = AccountRecovery(null, null, null)
      var lookups = 0
      var deliveries = 0
      def request(address: EmailAddress) = waitFor:
        recovery.links(address, ip, fuccess(429))(_ => 303) {
          lookups += 1
          fuccess(found)
        } { (_, _) =>
          deliveries += 1
          funit
        }
      val addresses =
        List(submitted, stored, EmailAddress("alice+tag@gmail.com"), EmailAddress("alice@googlemail.com"))
      assertEquals(addresses.map(request), List(303, 303, 303, 429))
      assertEquals(lookups, 3)
      assertEquals(deliveries, if found.isDefined then 3 else 0)
      assertEquals(request(EmailAddress("bob@example.org")), 303)
      assertEquals(request(EmailAddress("carol@example.org")), 429)
      assertEquals(lookups, 4)
      assertEquals(deliveries, if found.isDefined then 3 else 0)

  test("reopening accepts an ineligible request and a pending delivery identically"):
    val recovery = AccountRecovery(null, null, null)
    val pending = Promise[Unit]()
    def request(found: Option[(User, EmailAddress)]) = waitFor:
      recovery.links(submitted, ip, fuccess(429))(_ => 303)(fuccess(found))((_, _) => pending.future)
    assertEquals(request(None), 303)
    assertEquals(request(Some(alice -> stored)), 303)
    pending.success(())

  test("confirmation help reveals nothing without a signup proof for this username"):
    val path = "/contact/email-confirm/help"
    val req = RequestFactory.plain.createRequestHeader(
      RemoteConnection(ip.value, true, None),
      "GET",
      RequestTarget(path, path, Map("username" -> Seq("alice"))),
      "HTTP/1.1",
      Headers(),
      TypedMap.empty
    )
    val signup = EmailConfirm.cookie.name -> s"Alice:${stored.value}"
    val proof = "signupProof" -> "example"
    List(
      Map.empty[String, String],
      Map(signup),
      Map(proof),
      Map("email_confirm" -> "Bob:other@example.org", proof)
    )
      .foreach: values =>
        val header = req.addAttr(RequestAttrKey.Session, Cell(Session(values)))
        val status = waitFor(EmailConfirm.Help.getStatus(null, UserStr("alice"), header))
        assertEquals(status, EmailConfirm.Help.Status.Instructions)
    def hit = waitFor(EmailConfirm.Help.limited(req, fuccess(429))(fuccess(200)))
    (1 to 40).foreach(_ => assertEquals(hit, 200))
    assertEquals(hit, 429)

  test("mobile registration checks syntax and proof before consulting address availability"):
    given play.api.Mode = play.api.Mode.Test
    val validator = EmailAddressValidator(null, null, null, null)
    val forms = SecurityForm(null, null, validator, null, LameNameCheck(false))
    val form = forms.signup.registrationCode
    assert(form.bind(Map("email" -> "not an address")).hasErrors)
    assertEquals(form.bind(Map("email" -> submitted.value)).value, Some(submitted))
    List(false, true).foreach: available =>
      val challenges = MobileEmailChallenges()
      val (id, code) = challenges.create(submitted, "register")
      var lookups = 0
      var registrations = 0
      def submit(input: String) = waitFor:
        Signup.withVerifiedEmail(
          submitted,
          Some(email => challenges.consume(id, input, email, "register")),
          form, {
            lookups += 1
            fuccess(available)
          }
        ):
          registrations += 1
          fuccess(Signup.Result.AllSet(alice, submitted))
      assertEquals(submit("wrong"), Signup.Result.EmailCodeInvalid)
      assertEquals(lookups, 0)
      val result = submit(code)
      if available then assertEquals(result, Signup.Result.AllSet(alice, submitted))
      else
        result match
          case Signup.Result.FormInvalid(err) =>
            assertEquals(err.error("email").map(_.message), Some("error.email_unique"))
          case _ => fail("a duplicate address must keep the native field error")
      assertEquals(submit(code), Signup.Result.EmailCodeInvalid)
      assertEquals(lookups, 1)
      assertEquals(registrations, if available then 1 else 0)

class RecoveryIdentityTest extends TwoFactorFixture:
  private given RateLimit = RateLimit.Yes

  test("reopening delivers only to an eligible account's stored address"):
    fixture(): (users, _, user) =>
      val email = EmailAddress("alice@example.org")
      val name = UserStr(user.username.value)
      val reopen = Reopen(
        null,
        null,
        users,
        _ => fail("unexpected mail"),
        Secret("fixture"),
        StringToken.Transition.closed
      )(using
        summon[Executor],
        null
      )
      def check(who: UserStr, address: EmailAddress, moderated: Boolean = false) =
        waitFor(reopen.prepare(who, address, _ => fuccess(moderated)))
      assertEquals(check(UserStr("someone"), email), None)
      assertEquals(check(name, email), None)
      waitFor(users.disable(user, keepEmail = true, forever = false))
      assertEquals(check(name, EmailAddress("someone@example.org")), None)
      assertEquals(check(name, email, moderated = true), None)
      assertEquals(check(name, EmailAddress("Alice+tag@example.org")).map(_._2), Some(email))

  test("the native form keeps the email error when the verified address becomes unavailable during signup"):
    fixture(): (users, _, user) =>
      import reactivemongo.api.indexes.{ Index, IndexType }
      given play.api.Mode = play.api.Mode.Test
      val validator = EmailAddressValidator(users, null, null, null)
      val forms = SecurityForm(users, null, validator, null, LameNameCheck(false))
      val address = EmailAddress("concurrent@example.org")
      waitFor(users.coll.indexesManager.ensure(Index(Seq("email" -> IndexType.Ascending), unique = true)))
      val result = waitFor:
        Signup.withVerifiedEmail(
          address,
          Some(_ == address),
          forms.signup.registrationCode,
          forms.signup.available(address)
        ):
          users.setEmail(user.id, address) >>
            users
              .create(UserName("racer"), None, address, blind = false, mustConfirmEmail = false)
              .map: _ =>
                fail("the email index must reject the duplicate")
      result match
        case Signup.Result.FormInvalid(err) =>
          assertEquals(err.error("email").map(_.message), Some("error.email_unique"))
        case _ => fail("the email was claimed after verification")
      assertEquals(waitFor(users.exists(UserId("racer"))), false)

  test("a valid registration proof cannot replace or reactivate an existing account"):
    fixture(): (users, _, user) =>
      given play.api.Mode = play.api.Mode.Test
      val validator = EmailAddressValidator(users, null, null, null)
      val forms = SecurityForm(users, null, validator, null, LameNameCheck(false))
      val stored = EmailAddress("A.Lice@gmail.com")
      val submitted = EmailAddress("alice@googlemail.com")
      waitFor(users.setEmail(user.id, stored))
      waitFor(users.disable(user, keepEmail = true, forever = false))
      val original = waitFor(users.getPasswordHash(user.id))
      val fields = Map("email" -> submitted.value)
      assertEquals(forms.signup.registrationCode.bind(fields).value, Some(submitted))
      assertEquals(
        forms.signup.emailCheck.bind(fields).error("email").map(_.message),
        Some("error.email_unique")
      )
      val challenges = MobileEmailChallenges()
      val (id, code) = challenges.create(submitted, "register")
      val result = waitFor:
        Signup.withVerifiedEmail(
          submitted,
          Some(email => challenges.consume(id, code, email, "register")),
          forms.signup.registrationCode,
          forms.signup.available(submitted)
        ):
          fail("existing account reached insertion")
      assert(result.isInstanceOf[Signup.Result.FormInvalid])
      assertEquals(waitFor(users.email(user.id)), Some(stored))
      assertEquals(waitFor(users.getPasswordHash(user.id)), original)
      assert(waitFor(users.disabledById(user.id)).isDefined)

  test("web and native password login keep the second factor intact until a valid password is supplied"):
    fixture(): (users, verifier, user) =>
      val secret = Secret(java.util.Base64.getEncoder.encodeToString(Array.fill(32)(1.toByte)))
      val auth = Authenticator(PasswordHasher(secret, 2), users)
      val password = ClearPassword("correct")
      waitFor(auth.setPassword(user.id, password))
      val (active, codes, _) = enroll(users, verifier, user)
      val candidate = waitFor(auth.loginCandidateById(user.id)).map(_.copy(must2fa = true))
      def attempt(input: ClearPassword, token: String) =
        waitFor(auth.authenticateLogin(candidate, PasswordAndToken(input, Some(TotpToken(token))), verifier))
      val token = codes.head
      assertEquals(attempt(ClearPassword("wrong"), token), LoginCandidate.Result.InvalidUsernameOrPassword)
      assertEquals(attempt(password, token), LoginCandidate.Result.Success(active))
      assertEquals(attempt(password, token), LoginCandidate.Result.InvalidTotpToken)
      assertEquals(attempt(password, codes(1)), LoginCandidate.Result.Success(active))
