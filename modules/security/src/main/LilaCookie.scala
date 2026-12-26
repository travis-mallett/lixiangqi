package lila
package security

import play.api.mvc.*
import scalalib.SecureRandom

import lila.core.config.NetConfig
import play.api.mvc.request.{ Cell, RequestAttrKey }
import lila.core.id.SessionId
import lila.core.security.LilaCookie

final class LilaCookie(baker: SessionCookieBaker, config: NetConfig)(using mode: play.api.Mode)
    extends lila.core.security.LilaCookie:

  private def host(domain: String) =
    scala.util.Try(java.net.URI.create("http://" + domain).getHost).toOption.flatMap(Option(_))
  private val cookieDomain = host(config.domain.value)
  private val secure = mode.isProd || config.baseUrl.value.startsWith("https:")
  private val sameHost = cookieDomain.exists: web =>
    (config.socketDomains ::: config.socketAlts).forall(domain =>
      host(domain).exists(_.equalsIgnoreCase(web))
    )
  private val hostName = "__Host-" + baker.COOKIE_NAME
  private val sessionName = if sameHost && secure then hostName else baker.COOKIE_NAME

  private def sessionCookie(value: String, remember: Boolean): Cookie =
    cookie(sessionName, value, if remember then None else Some(0), Some(true))
      .copy(domain = if sameHost then None else cookieDomain)

  // Keep Play's existing codec. A host cookie takes precedence even when it contains
  // only a guest identity, so a stale domain cookie cannot undo logout.
  private[security] def readSession(req: RequestHeader): RequestHeader =
    req.cookies
      .get(hostName)
      .fold(req): c =>
        req.addAttr(
          RequestAttrKey.Session,
          Cell(baker.decodeFromCookie(Some(c.copy(name = baker.COOKIE_NAME))))
        )

  private[security] def migrate(req: RequestHeader, res: Result): Result =
    val hostCookie = req.cookies.get(hostName)
    val old = if sameHost then req.cookies.get(baker.COOKIE_NAME) else hostCookie
    old match
      case Some(previous) if secure =>
        val updated =
          if res.newCookies.exists(_.name == sessionName) || (sameHost && hostCookie.isDefined) then res
          else if req.session.data.nonEmpty then
            res.withCookies(sessionCookie(previous.value, isRememberMe(req)))
          else return res
        val domain = if sameHost then cookieDomain else None
        updated.discardingCookies(DiscardingCookie(previous.name, "/", domain, secure = true))
      case _ => res

  def sessionFilter(using Executor): EssentialFilter = new EssentialFilter:
    def apply(next: EssentialAction): EssentialAction = EssentialAction: req =>
      if !secure || lila.common.HTTPRequest.isAssets(req) then next(req)
      else
        val selected = readSession(req)
        next(selected).map(migrate(selected, _))

  def makeSessionId(using RequestHeader): Cookie = session(LilaCookie.sessionId, generateSessionId().value)

  def generateSessionId(): SessionId = SessionId(SecureRandom.nextString(22))

  def session(name: String, value: String, remember: Boolean = true)(using RequestHeader): Cookie =
    withSession(remember):
      _ + (name -> value)

  def newSession(using RequestHeader): Cookie =
    withSession(remember = false)(_ => Session.emptyCookie)

  def withSession(remember: Boolean)(op: Session => Session)(using req: RequestHeader): Cookie =
    sessionCookie(
      baker.encode:
        baker.serialize:
          op:
            val withRemember =
              if remember then req.session - LilaCookie.noRemember
              else req.session + (LilaCookie.noRemember -> "1")
            withRemember + (LilaCookie.sessionId -> generateSessionId().value)
      ,
      remember
    )

  def cookie(
      name: String,
      value: String,
      maxAge: Option[Int] = None,
      httpOnly: Option[Boolean] = None
  ): Cookie =
    Cookie(
      name,
      value,
      maxAge = if maxAge.has(0) then none else maxAge.orElse(baker.maxAge).orElse(86400.some),
      path = "/",
      domain = cookieDomain,
      secure = secure,
      httpOnly = httpOnly | baker.httpOnly,
      sameSite = Cookie.SameSite.Lax.some
    )

  def isRememberMe(req: RequestHeader) = !req.session.get(LilaCookie.noRemember).has("1")

  def ensure(req: RequestHeader)(res: Result): Result =
    if req.session.data.contains(LilaCookie.sessionId) then res
    else res.withCookies(makeSessionId(using req))

  def ensureAndGet(req: RequestHeader)(res: SessionId => Fu[Result])(using Executor): Fu[Result] =
    LilaCookie.sid(req) match
      case Some(sessionId) => res(SessionId(sessionId))
      case None =>
        val sid = generateSessionId()
        res(sid).map:
          _.withCookies(session(LilaCookie.sessionId, sid.value)(using req))
