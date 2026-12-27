package lila.security

import com.softwaremill.tagging.*
import play.api.data.*
import play.api.i18n.Lang
import play.api.mvc.{ Request, RequestHeader }
import scalalib.cache.ExpireSetMemo

import lila.common.HTTPRequest
import lila.core.config.NetConfig
import lila.core.email.UserIdOrEmail
import lila.core.net.{ ApiVersion, IpAddress, ValidReferrer }
import lila.core.security.IsProxy
import lila.memo.{ RateLimit, SettingStore }
import lila.security.SecurityForm.SignupData
import lila.oauth.Protocol.ClientId

final class Signup(
    store: SessionStore,
    api: SecurityApi,
    ipTrust: IpTrust,
    canSendEmails: SettingStore[Boolean] @@ lila.mailer.CanSendEmails,
    forms: SecurityForm,
    emailConfirm: EmailConfirm,
    turnstile: Turnstile,
    passwordHasher: PasswordHasher,
    authenticator: Authenticator,
    userRepo: lila.user.UserRepo,
    attachments: lila.memo.Attachments,
    disposableEmailAttempt: DisposableEmailAttempt,
    verifyMail: VerifyMail,
    pwnedApi: PwnedApi,
    cacheApi: lila.memo.CacheApi,
    netConfig: NetConfig,
    externalIdentities: lila.user.ExternalIdentityRepo
)(using Executor, lila.core.config.RateLimit):

  private enum MustConfirmEmail(val value: Boolean):
    case NoCantSend extends MustConfirmEmail(false)
    case NoSimpleSignup extends MustConfirmEmail(false)
    case NoMobileVerified extends MustConfirmEmail(false)
    case NoProviderVerified extends MustConfirmEmail(false)
    case YesAnyway extends MustConfirmEmail(true)
    case YesBecausePrintExists extends MustConfirmEmail(true)
    case YesBecausePrintMissing extends MustConfirmEmail(true)
    case YesBecauseIpExists extends MustConfirmEmail(true)
    case YesBecauseIpSusp extends MustConfirmEmail(true)
    case YesBecauseUA extends MustConfirmEmail(true)
    case YesBecauseEmailDomain extends MustConfirmEmail(true)

  private object MustConfirmEmail:
    def apply(
        data: SignupData,
        suspIp: Boolean,
        simpleSignup: Option[lila.oauth.OAuthSignedClient.SimpleSignup],
        mobileVerified: Boolean,
        providerEmail: Option[EmailAddress]
    )(using req: RequestHeader): Fu[MustConfirmEmail] =
      if providerEmail.contains(data.email) then fuccess(NoProviderVerified)
      else if mobileVerified then fuccess(NoMobileVerified)
      else if !canSendEmails.get() then fuccess(NoCantSend)
      else if simpleSignup.exists(_.email == data.email) then fuccess(NoSimpleSignup)
      else
        val ip = HTTPRequest.ipAddress(req)
        store.recentByIpExists(ip, 7.days).flatMap { ipExists =>
          if ipExists then fuccess(YesBecauseIpExists)
          else if UserAgentParser.trust.isSuspicious(req) then fuccess(YesBecauseUA)
          else
            data.fingerPrint.fold[Fu[MustConfirmEmail]](fuccess(YesBecausePrintMissing)): fp =>
              store
                .recentByPrintExists(fp)
                .map: printFound =>
                  if printFound then YesBecausePrintExists
                  else if suspIp then YesBecauseIpSusp
                  else if data.email.domain.exists: dom =>
                      DisposableEmailDomain.whitelisted(dom) && !DisposableEmailDomain.isOutlook(dom)
                  then YesAnyway
                  else YesBecauseEmailDomain
        }

  private val dedupCache =
    cacheApi.notLoading[(SecurityForm.SignupData, String, Option[String]), Signup.Result](16, "signup.dedup"):
      _.expireAfterWrite(3.seconds).buildAsync()

  private val dedupSimpleSignupEmail = ExpireSetMemo[EmailAddress](1.day)

  def website(
      blind: Boolean,
      simpleSignup: Option[lila.oauth.OAuthSignedClient.SimpleSignup],
      externalIdentity: Option[ExternalLogin.Identity] = None
  )(using
      req: Request[?]
  )(using Lang, FormBinding, Option[ValidReferrer], IsProxy): Fu[Signup.Result] =
    submit(blind, simpleSignup, none, externalIdentity)

  def mobile(
      verifyEmail: EmailAddress => Boolean,
      externalIdentity: Option[ExternalLogin.Identity] = None
  )(using Request[?], Lang, FormBinding, Option[ValidReferrer], IsProxy): Fu[Signup.Result] =
    submit(
      blind = false,
      simpleSignup = none,
      verifyEmail = verifyEmail.some,
      externalIdentity = externalIdentity
    )

  private def submit(
      blind: Boolean,
      simpleSignup: Option[lila.oauth.OAuthSignedClient.SimpleSignup],
      verifyEmail: Option[EmailAddress => Boolean],
      externalIdentity: Option[ExternalLogin.Identity]
  )(using
      req: Request[?],
      lang: Lang,
      binding: FormBinding,
      referrer: Option[ValidReferrer],
      proxy: IsProxy
  ): Fu[Signup.Result] =
    val client = if verifyEmail.isDefined then "lixiangqi_mobile"
    else simpleSignup.fold("website")(_.client.clientId.value)
    val turnstileSuccess = if simpleSignup.isDefined || verifyEmail.isDefined then fuccess(true)
    else turnstile.verify()
    lazy val form =
      if verifyEmail.isDefined then forms.signup.mobile(externalIdentity.isDefined).form
      else forms.signup.full(simpleSignup, external = externalIdentity.isDefined).form
    turnstileSuccess
      .flatMap: turnstileSuccess =>
        if !turnstileSuccess then fuccess(Signup.Result.TurnstileFail)
        else
          val ip = HTTPRequest.ipAddress(req)
          val data = for
            (u, e) <- forms.signup.preForm.bindFromRequest().value
            domain <- e.domain
          yield (u, domain.lower)
          for
            _ <- data.so: (username, emailDomain) =>
              (disposableEmailAttempt.prevAttempts(username, ip).size > 0).so:
                verifyMail.refreshIfOk(emailDomain)
            _ <- forms.preloadEmailDns()
            res <- form
              .bindFromRequest()
              .fold[Fu[Signup.Result]](
                err =>
                  fuccess:
                    disposableEmailAttempt.onFail(err, ip)
                    Signup.Result.FormInvalid(err.tap(signupErrLog))
                ,
                data =>
                  Signup.withVerifiedEmail(data.email, verifyEmail, form, forms.signup.available(data.email)):
                    dedupCache.getFuture(
                      (data, client, externalIdentity.map(_.key)),
                      _ =>
                        if simpleSignup.exists(s => dedupSimpleSignupEmail.get(s.email))
                        then fuccess(Signup.Result.SimpleSignupDuplicate)
                        else
                          for
                            suspIp <- ipTrust.isSuspicious(ip)
                            pwned <-
                              if externalIdentity.isDefined then fuccess(IsPwned.No)
                              else pwnedApi.isPwned(data.clearPassword)
                            result <- signupRateLimit(data.username.id, suspIp = suspIp):
                              MustConfirmEmail(
                                data,
                                suspIp = suspIp,
                                simpleSignup,
                                mobileVerified = verifyEmail.isDefined,
                                providerEmail = externalIdentity.flatMap(_.verifiedEmail)
                              ).flatMap: mustConfirm =>
                                val passwordHash = Option
                                  .when(externalIdentity.isEmpty)(authenticator.passEnc(data.clearPassword))
                                (externalIdentity.isDefined.so(externalIdentities.ready) >> signupPicture
                                  .flatMap: picture =>
                                    userRepo.create(
                                      data.username,
                                      passwordHash,
                                      data.email,
                                      blind = blind,
                                      mustConfirmEmail = mustConfirm.value,
                                      externalIdentity = externalIdentity.map(_.key),
                                      flag = data.country.profileFlag,
                                      picture = picture
                                    ))
                                  .orFail(s"No user could be created for ${data.username}")
                                  .addEffect: user =>
                                    if verifyEmail.isEmpty || !req
                                        .getQueryString("client")
                                        .contains("xiangqi-kids")
                                    then lila.common.Bus.pub(lila.core.security.AccountRegistered(user))
                                    monitor(
                                      data,
                                      mustConfirm,
                                      ipTrust.reqData(req),
                                      ipSusp = suspIp,
                                      client = client
                                    )
                                    logSignup(
                                      req,
                                      user,
                                      data.email,
                                      data.fingerPrint,
                                      mustConfirm,
                                      pwned
                                    )
                                    simpleSignup.foreach(s => dedupSimpleSignupEmail.put(s.email))
                                  .flatMap:
                                    confirmOrAllSet(data.email, mustConfirm, data.fingerPrint, none, pwned)
                          yield result
                    )
              )
          yield
            lila.mon.user.register.result(client, res.key).increment()
            res
      .recover { case lila.core.security.SubmissionRejected(code) =>
        Signup.Result.FormInvalid(
          form.bindFromRequest().withError("picture", code)
        )
      }
      .recover(
        lila.db.recoverDuplicateKey(_ => Signup.duplicateUsername(form))
      )

  private def signupPicture(using req: Request[?]): Fu[Option[lila.memo.ProfilePictureUpload]] =
    val picture = req.body match
      case content: play.api.mvc.AnyContent => content.asMultipartFormData.flatMap(_.file("picture"))
      case _ => None
    picture.traverse: part =>
      if part.fileSize <= 0 || part.fileSize > lila.memo.Attachment.pictureMaxBytes then
        fufail(lila.core.security.SubmissionRejected("profilePictureFormat"))
      else
        scala.concurrent.Future:
          new lila.memo.ProfilePictureUpload(
            attachments,
            scala.concurrent.blocking(java.nio.file.Files.readAllBytes(part.ref.path))
          )

  private def confirmOrAllSet(
      email: EmailAddress,
      mustConfirm: MustConfirmEmail,
      fingerPrint: Option[FingerPrint],
      apiVersion: Option[ApiVersion],
      pwned: IsPwned
  )(user: User)(using RequestHeader, Lang, Option[ValidReferrer]): Fu[Signup.Result] =
    store.deletePreviousSessions(user) >> {
      if mustConfirm.value then
        emailConfirm.send(user, email) >> {
          if emailConfirm.effective then
            for _ <- api.saveSignup(user.id, apiVersion, fingerPrint, pwned)
            yield Signup.Result.ConfirmEmail(user, email)
          else fuccess(Signup.Result.AllSet(user, email))
        }
      else fuccess(Signup.Result.AllSet(user, email))
    }

  private def monitor(
      data: SecurityForm.SignupData,
      confirm: MustConfirmEmail,
      ipData: IpTrust.IpData,
      ipSusp: Boolean,
      client: String
  ) =
    lila.mon.user.register
      .count(
        confirm = confirm.toString,
        ipSusp = ipSusp,
        fp = data.fp.isDefined,
        proxy = ipData.proxy.name,
        country = ipData.location.shortCountry,
        client = client
      )
      .increment()
    lila.mon.user.register.mustConfirmEmail(confirm.toString).increment()

  private lazy val signupRateLimitPerIP = RateLimit.composite[IpAddress](
    key = "account.create.ip"
  )(
    ("fast", 10, 10.minutes),
    ("slow", 150, 1.day)
  )

  private val rateLimitDefault = fuccess(Signup.Result.RateLimited)

  private def signupRateLimit(id: UserId, suspIp: Boolean)(
      f: => Fu[Signup.Result]
  )(using req: RequestHeader): Fu[Signup.Result] =
    val ipCost = if suspIp then 2 else 1
    passwordHasher
      .rateLimit[Signup.Result](
        rateLimitDefault,
        enforce = netConfig.rateLimit,
        ipCost = ipCost
      )(id.into(UserIdOrEmail), req): _ =>
        signupRateLimitPerIP(HTTPRequest.ipAddress(req), rateLimitDefault, cost = ipCost)(f)

  private def logSignup(
      req: RequestHeader,
      user: User,
      email: EmailAddress,
      fingerPrint: Option[FingerPrint],
      mustConfirm: MustConfirmEmail,
      pwned: IsPwned
  ) =
    disposableEmailAttempt.onSuccess(user.username, email, HTTPRequest.ipAddress(req))
    authLog(
      user.username.into(UserStr),
      email.value,
      s"fp: $fingerPrint mustConfirm: $mustConfirm fp: ${fingerPrint.so(_.value)} ip: ${HTTPRequest.ipAddress(req)} pwned: $pwned"
    )

  private def signupErrLog(err: Form[?]) = for
    username <- err("username").value
    email <- err("email").value
  yield
    if err.errors.exists(_.messages.contains("error.email_acceptable")) &&
      err("email").value.exists(EmailAddress.isValid)
    then authLog(UserStr(username), email, "Signup with unacceptable email")

  private def authLog(user: UserStr, email: String, msg: String) =
    loggerAuth.info(s"$user $email $msg")

object Signup:

  private def duplicateUsername(form: Form[?]) =
    Result.FormInvalid(form.withGlobalError("usernameAlreadyUsed"))

  private[security] def withVerifiedEmail(
      email: EmailAddress,
      verify: Option[EmailAddress => Boolean],
      form: Form[?],
      available: => Fu[Boolean]
  )(register: => Fu[Result])(using Executor): Fu[Result] =
    verify match
      case None => register // Web signup has already checked uniqueness in the form.
      case Some(check) if !check(email) => fuccess(Result.EmailCodeInvalid)
      case Some(_) =>
        def duplicateEmail = Result.FormInvalid(form.withError("email", "error.email_unique"))
        available.flatMap:
          if _ then
            // Another registration can claim this address between the check and the insert.
            register.recoverWith:
              lila.db.recoverDuplicateKey: _ =>
                available.map(free => if free then duplicateUsername(form) else duplicateEmail)
          else fuccess(duplicateEmail)

  enum Result(val key: String):
    case FormInvalid(err: Form[?]) extends Result("formError")
    case TurnstileFail extends Result("turnstileFail")
    case EmailCodeInvalid extends Result("emailCodeInvalid")
    case RateLimited extends Result("rateLimited")
    case SimpleSignupDuplicate extends Result("simpleSignupDuplicate")
    case ForbiddenNetwork extends Result("forbiddenNetwork")
    case ConfirmEmail(user: User, email: EmailAddress) extends Result("confirmEmail")
    case AllSet(user: User, email: EmailAddress) extends Result("allSet")
