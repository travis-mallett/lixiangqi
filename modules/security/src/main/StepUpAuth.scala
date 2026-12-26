package lila.security

import java.nio.charset.StandardCharsets.UTF_8
import java.security.MessageDigest
import java.util.Base64
import play.api.mvc.RequestHeader

import lila.memo.CacheApi

/** A confirmation belongs to one login, one account and its current second factor. Reading a form must not
  * extend the five-minute window or spend the pending action.
  */
final class StepUpAuth(cache: CacheApi):
  import StepUpAuth.*

  private val grants = cache.notLoadingSync[(String, UserId), Grant](4096, "account.confirmations"):
    _.maximumSize(4096).expireAfterWrite(5.minutes).build()

  private def browser(using req: RequestHeader) = req.session.get("sessionId").filter(_.nonEmpty)

  private def target(url: String)(using req: RequestHeader): Option[Scope] =
    val path = url.takeWhile(c => c != '?' && c != '#')
    if path == routes.ExternalAuth.linkExisting.url then
      req.cookies.get(linkCookie.name).map(cookie => Scope.Existing(cookie.value))
    else Some(Scope.Web(path))

  def confirmWeb(user: User, url: String, provider: Boolean)(using RequestHeader): Unit =
    for
      session <- browser
      scope <- target(url)
    do issue(session, user, scope, provider)

  def confirmed(user: User, url: String, providerOnly: Boolean = false)(using RequestHeader): Boolean =
    browser.exists(s => target(url).exists(scope => access(s, user, scope, providerOnly, spend = false)))

  def take(user: User, url: String, providerOnly: Boolean = false)(using RequestHeader): Boolean =
    browser.exists(s => target(url).exists(scope => access(s, user, scope, providerOnly, spend = true)))

  def mobileBinding(using req: RequestHeader): Option[String] =
    lila.common.HTTPRequest.bearer(req).map(b => "oauth:" + digest(b.value.getBytes(UTF_8)))

  def confirmMobile(user: User)(using RequestHeader): Unit =
    mobileBinding.foreach(s => issue(s, user, Scope.Mobile, provider = false))

  def mobile(user: User, action: MobileAction, spend: Boolean = false)(using RequestHeader): Boolean =
    mobileBinding.exists(s => access(s, user, Scope.Native(action), providerOnly = false, spend))

  def mobileConfirmed(user: User)(using RequestHeader): Boolean =
    mobileBinding.exists(s => grants.getIfPresent(s -> user.id).exists(_.active(user)))

  private[security] def issue(binding: String, user: User, scope: Scope, provider: Boolean): Unit =
    grants.put(binding -> user.id, new Grant(scope, provider, factor(user)))

  private[security] def access(
      binding: String,
      user: User,
      scope: Scope,
      providerOnly: Boolean,
      spend: Boolean
  ): Boolean =
    grants.getIfPresent(binding -> user.id).exists(_.use(user, scope, providerOnly, spend))

object StepUpAuth:
  val linkCookie = BrowserBinding("external_link")

  def formTarget(path: String): String =
    if path.startsWith(routes.Account.twoFactor.url + "/") then routes.Account.twoFactor.url
    else path

  enum MobileAction:
    case Sessions, Enroll
    case Change(kind: String)
    case Link(provider: String)
    case Unlink(provider: String)

  private[security] enum Scope:
    case Web(path: String)
    case Existing(binding: String)
    case Native(action: MobileAction)
    case Mobile, SessionsRead, Spent

  private def digest(bytes: Array[Byte]): String =
    Base64.getUrlEncoder.withoutPadding.encodeToString(MessageDigest.getInstance("SHA-256").digest(bytes))

  private def factor(user: User) = user.totpSecret.map(s => digest(s.secret))

  // Native clients confirm before they specify an action. The first form or sessions request
  // narrows the grant in place, so a read or an invalid form cannot renew it.
  private final class Grant(private var scope: Scope, provider: Boolean, enrolled: Option[String]):
    def active(user: User): Boolean = synchronized:
      scope != Scope.Spent && scope != Scope.SessionsRead && enrolled == factor(user)

    def use(user: User, requested: Scope, providerOnly: Boolean, spend: Boolean): Boolean = synchronized:
      if enrolled != factor(user) || providerOnly && !provider then false
      else if scope == Scope.SessionsRead then !spend && requested == Scope.Native(MobileAction.Sessions)
      else
        if scope == Scope.Mobile && requested.isInstanceOf[Scope.Native] then scope = requested
        if scope == Scope.Spent || scope != requested then false
        else
          if spend then
            scope =
              if requested == Scope.Native(MobileAction.Sessions) then Scope.SessionsRead else Scope.Spent
          true
