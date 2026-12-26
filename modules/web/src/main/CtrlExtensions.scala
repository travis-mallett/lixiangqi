package lila.web

import play.api.i18n.Lang
import play.api.mvc.*
import scalalib.net.UserAgent

import lila.common.{ HTTPRequest, ClientName }
import lila.core.config.BaseUrl
import lila.core.i18n.Translate
import lila.core.perf.UserWithPerfs
import lila.core.pref.Pref
import lila.ui.Context

trait CtrlExtensions extends play.api.mvc.ControllerHelpers with ResponseHeaders:

  def baseUrl: BaseUrl

  given (using ctx: Context): Lang = ctx.lang
  given (using ctx: Context): Translate = ctx.translate
  given (using ctx: Context): RequestHeader = ctx.req
  given (using ctx: Context): Pref = ctx.pref
  given (using req: RequestHeader): UserAgent = HTTPRequest.userAgent(req)
  given (using req: RequestHeader): ClientName = ClientName(req)

  given Conversion[UserWithPerfs, User] = _.user

  extension (req: RequestHeader)
    def ipAddress = HTTPRequest.ipAddress(req)
    def client = ClientName(req)
    def sid = lila.core.security.LilaCookie.sid(req)

  extension (result: Result)
    def toFuccess = Future.successful(result)
    def flashSuccess(msg: String): Result = result.flashing("success" -> msg)
    def flashSuccess: Result = flashSuccess("")
    def flashFailure(msg: String): Result = result.flashing("failure" -> msg)
    def flashFailure: Result = flashFailure("")
    def withCanonical(url: String): Result =
      result.withHeaders(LINK -> s"<${baseUrl}${url}>; rel=\"canonical\"")
    def withCanonical(url: Call): Result = withCanonical(url.url)
    def enforceCrossSiteIsolation(using req: RequestHeader): Result =
      result.withHeaders(crossOriginPolicy.forReq(req)*)
    def noCache: Result = result.withHeaders(
      CACHE_CONTROL -> "no-cache, no-store, must-revalidate",
      EXPIRES -> "0"
    )
    def headerCacheSeconds(seconds: Int) = result.withHeaders(CACHE_CONTROL -> s"max-age=$seconds")
    def hasPersonalData = result.noCache
    def noProxyBuffer = result.withHeaders("X-Accel-Buffering" -> "no")
    def withServiceWorker(using RequestHeader) =
      result.enforceCrossSiteIsolation.withHeaders("Service-Worker-Allowed" -> "/")
    def withFileName(name: String, asInline: Boolean) =
      result.withHeaders(CONTENT_DISPOSITION -> ContentDisposition(name, asInline))
    def asAttachment(name: String) = result.withFileName(name, asInline = false)
    def asAttachmentStream(name: String) = result.noProxyBuffer.asAttachment(name)

private[web] object ContentDisposition:
  def apply(name: String, asInline: Boolean): String =
    val kind = if asInline then "inline" else "attachment"
    val cleaned = name.filterNot(_.isControl).replace('/', '_').replace('\\', '_').trim
    val filename = cleaned match
      case "" | "." | ".." => "download"
      case other => other
    val fallback = filename.map: c =>
      if c <= 127 && (c.isLetterOrDigit || "._-".contains(c)) then c else '_'
    val header = s"$kind; filename=$fallback"
    if filename == fallback then header
    else
      // RFC 6266 and 8187 use UTF-8 percent encoding, without form-style spaces or literal asterisks.
      val encoded = java.net.URLEncoder
        .encode(filename, java.nio.charset.StandardCharsets.UTF_8)
        .replace("+", "%20")
        .replace("*", "%2A")
      s"$header; filename*=UTF-8''$encoded"
