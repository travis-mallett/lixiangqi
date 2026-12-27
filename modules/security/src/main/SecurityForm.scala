package lila.security

import play.api.data.*
import play.api.data.Forms.*
import play.api.data.validation.Constraints
import play.api.mvc.{ Request, RequestHeader }

import lila.common.Form.*
import lila.common.Form as LilaForm
import lila.user.LameName
import lila.core.security.ClearPassword
import lila.user.TotpToken
import lila.oauth.OAuthSignedClient.SimpleSignup
import lila.mon.extensions.*

final class SecurityForm(
    userRepo: lila.user.UserRepo,
    authenticator: Authenticator,
    emailValidator: EmailAddressValidator,
    stepUp: StepUpAuth,
    lameNameCheck: LameNameCheck
)(using ec: Executor, mode: play.api.Mode):

  import SecurityForm.*

  private val newPasswordField =
    nonEmptyText(minLength = 4, maxLength = 999).verifying(PasswordCheck.newConstraint)
  private def newPasswordFieldForMe(using me: Me) =
    newPasswordField.verifying(PasswordCheck.sameConstraint(me.username.into(UserStr)))

  private[security] val anyUserStrField =
    LilaForm.cleanNonEmptyText(minLength = 2, maxLength = 30).into[UserStr]

  def myUsernameField(using me: Me) =
    anyUserStrField.verifying("validation:usernameDoesnTMatchTheCurrentlyLoggedInAccount", _.is(me))

  private[security] val anyEmail: Mapping[EmailAddress] =
    LilaForm
      .cleanNonEmptyText(minLength = 6, maxLength = EmailAddress.maxLength)
      .verifying(Constraints.emailAddress)
      .verifying("error.email", EmailAddress.isValid)
      .into[EmailAddress]

  private[security] val sendableEmail = anyEmail.verifying(emailValidator.sendableConstraint)

  private val acceptableEmail = sendableEmail
    .verifying(emailValidator.plusConstraint)
    .verifying(emailValidator.withAcceptableDns)

  private def fullyValidEmail(using me: Option[Me]) =
    acceptableEmail.verifying(emailValidator.uniqueConstraint(me))

  private val preloadEmailDnsForm = Form(single("email" -> sendableEmail))

  def preloadEmailDns()(using req: Request[?], formBinding: FormBinding): Funit =
    preloadEmailDnsForm
      .bindFromRequest()
      .fold(_ => funit, emailValidator.preloadDns)

  object signup extends lila.core.security.SignupFormFields:

    val emailField: Mapping[EmailAddress] = fullyValidEmail(using none)

    private val newUsernameConstraints = LilaForm.username.lengthConstraints(20) ++ List(
      Constraints.pattern(
        regex = lila.user.nameRules.newUsernamePrefix,
        error = "usernamePrefixInvalid"
      ),
      Constraints.pattern(
        regex = lila.user.nameRules.newUsernameSuffix,
        error = "usernameSuffixInvalid"
      ),
      Constraints.pattern(
        regex = lila.user.nameRules.newUsernameChars,
        error = "usernameCharsInvalid"
      ),
      Constraints.pattern(
        regex = lila.user.nameRules.newUsernameLetters,
        error = "usernameCharsInvalid"
      )
    )

    private val anyUsername: Mapping[UserName] = LilaForm
      .trim(nonEmptyText)
      .verifying(newUsernameConstraints*)
      .into[UserName]
      .verifying("usernameUnacceptable", u => !lameNameCheck.value || !LameName.username(u))

    val uniqueUsername: Mapping[UserName] = anyUsername.verifying(
      "usernameAlreadyUsed",
      u => u.id.noGhost && !userRepo.exists(u).await(2.seconds, "signupUsername")
    )

    def firstUsernameError(username: String)(using lila.core.i18n.Translate): Option[String] =
      newUsernameConstraints
        .map(_.apply(username))
        .collectFirst:
          case play.api.data.validation.Invalid(e :: _) =>
            lila.core.i18n.I18nKey(e.message).txt(e.args*)

    val emailCheck = Form(single("email" -> emailField))
    val registrationCode = Form(single("email" -> acceptableEmail))

    private[security] def available(email: EmailAddress): Fu[Boolean] =
      emailValidator.uniqueAsync(email, none)

    private val agreementBool = boolean.verifying(b => b)

    private val agreement = mapping(
      "assistance" -> agreementBool,
      "nice" -> agreementBool,
      "account" -> agreementBool
    )(AgreementData.apply)(unapply)

    def full(simpleSignup: Option[SimpleSignup], external: Boolean = false): SignupForm =
      build(simpleSignup, external, emailField)

    // Native signups check availability only after the email proof has been verified.
    private[security] def mobile(external: Boolean): SignupForm = build(none, external, acceptableEmail)

    private def build(
        simpleSignup: Option[SimpleSignup],
        external: Boolean,
        email: Mapping[EmailAddress]
    ): SignupForm =
      val base = Form:
        mapping(
          "username" -> uniqueUsername,
          "password" -> (if external then ignored("") else newPasswordField),
          "email" -> email,
          "agreement" -> agreement,
          "fp" -> optional(nonEmptyText),
          "country" -> signupCountryMapping
        )(SignupData.apply)(unapply)
          .verifying(PasswordCheck.errorSame, x => x.password != x.username.value)

      simpleSignup match
        case None => SignupForm(base, simple = false)
        case Some(prefill) =>
          SignupForm(
            form = base.fill:
              SignupData(
                username = prefill.username,
                password = "",
                email = prefill.email,
                agreement = AgreementData(true, true, true),
                fp = none
              )
            ,
            simple = true
          )

    def preForm = Form(tuple("username" -> anyUsername, "email" -> sendableEmail))

  def passwordReset = Form:
    mapping(
      "email" -> sendableEmail // allow unacceptable emails for BC
    )(PasswordReset.apply)(_ => None)

  case class PasswordResetConfirm(newPasswd1: String, newPasswd2: String, token: TotpToken):
    def samePasswords = newPasswd1 == newPasswd2

  def passwdResetForMe(using me: Me) = Form(
    mapping(
      "newPasswd1" -> newPasswordFieldForMe,
      "newPasswd2" -> newPasswordFieldForMe,
      "token" -> optionalToken
    )(PasswordResetConfirm.apply)(unapply)
      .verifying("newPasswordsDontMatch", _.samePasswords)
  )

  def magicLink = Form:
    mapping(
      "email" -> sendableEmail // allow unacceptable emails for BC
    )(MagicLink.apply)(_ => None)

  def webAccount(using me: Me, req: RequestHeader): Fu[AccountForms] =
    authenticator.loginCandidate.map: candidate =>
      val password = text(maxLength = 999).verifying(
        "incorrectPassword",
        p =>
          SecurityForm.checkPassword(candidate, p)(
            stepUp.take(candidate.user, StepUpAuth.formTarget(req.path), providerOnly = true)
          )
      )
      new AccountForms(password, candidate.isBlanked)

  // Installed clients send an empty password here after confirming on the previous screen.
  // The native controller binds these forms only within the bearer-bound confirmation.
  def mobileAccount = new AccountForms(ignored(""), passwordless = false)

  final class AccountForms private[security] (password: Mapping[String], val passwordless: Boolean):
    def changeEmail(old: Option[EmailAddress])(using Me) =
      Form(
        mapping(
          "passwd" -> password,
          "email" -> fullyValidEmail.verifying(emailValidator.differentConstraint(old))
        )(ChangeEmail.apply)(unapply)
      ).fillOption(old.map { ChangeEmail("", _) })

    def setupTwoFactor = Form:
      mapping(
        "secret" -> nonEmptyText,
        "passwd" -> password,
        "token" -> nonEmptyText.into[TotpToken]
      )(TwoFactor.apply)(unapply)

    def disableTwoFactor = Form:
      tuple("passwd" -> password, "token" -> totpCheckField)

    def closeAccount(using Me) = Form:
      mapping(
        "username" -> myUsernameField,
        "passwd" -> password,
        "token" -> optionalToken,
        "forever" -> boolean
      )((_, _, token, forever) => (token, forever))(_ => None)

    def toggleKid = Form(single("passwd" -> password))

    def deleteAccount(using Me) = Form:
      mapping(
        "username" -> myUsernameField,
        "passwd" -> password,
        "understand" -> boolean.verifying("validation:itSAnImportantPoint", identity[Boolean])
      )((_, _, _) => ())(_ => None)

  def accountCode = Form(single("token" -> totpCheckField))

  private def optionalToken =
    optional(totpCheckField).transform[TotpToken](_.getOrElse(TotpToken("")), _.some)

  private def totpCheckField = text.into[TotpToken]

  def fixEmail(old: EmailAddress) =
    Form(
      single("email" -> fullyValidEmail(using none).verifying(emailValidator.differentConstraint(old.some)))
    ).fill(old)

  def modEmail(user: User) = Form(
    single("email" -> optional(anyEmail.verifying(emailValidator.uniqueConstraint(user.some))))
  )

  def reopen = Form:
    mapping(
      "username" -> anyUserStrField,
      "email" -> sendableEmail // allow unacceptable emails for BC
    )(Reopen.apply)(_ => None)

object SecurityForm:

  private[security] def checkPassword(candidate: LoginCandidate, password: String)(
      provider: => Boolean
  ): Boolean =
    if candidate.isBlanked then provider
    else password.nonEmpty && candidate.check(ClearPassword(password))

  case class SignupForm(form: Form[SignupData], simple: Boolean)

  case class AgreementData(
      assistance: Boolean,
      nice: Boolean,
      account: Boolean
  )

  case class SignupData(
      username: UserName,
      password: String,
      email: EmailAddress,
      agreement: AgreementData,
      fp: Option[String],
      country: SignupCountry = SignupCountry(None, false)
  ):
    def fingerPrint = FingerPrint.from(fp.filter(_.nonEmpty))
    def clearPassword = ClearPassword(password)

  case class SignupCountry(flag: Option[lila.core.user.FlagCode], optOut: Boolean):
    def profileFlag = if optOut then None else flag

  val signupCountryMapping: Mapping[SignupCountry] = mapping(
    "flag" -> optional(text.into[lila.core.user.FlagCode].verifying(lila.user.Flags.codeSet.contains)),
    "optOut" -> boolean
  )(SignupCountry.apply)(unapply)
    .verifying("signupCountryRequired", c => c.flag.isDefined || c.optOut)

  case class PasswordReset(email: EmailAddress)

  case class MagicLink(email: EmailAddress)

  case class Reopen(username: UserStr, email: EmailAddress)

  case class ChangeEmail(passwd: String, email: EmailAddress)

  case class TwoFactor(secret: String, passwd: String, token: TotpToken)
