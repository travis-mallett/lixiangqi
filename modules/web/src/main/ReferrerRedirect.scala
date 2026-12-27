package lila.web

import java.net.URI
import io.mola.galimatias.URL

import scala.util.Try

import lila.core.config.BaseUrl
import lila.core.net.ValidReferrer
import play.api.mvc.{ Call, RequestHeader }
import lila.common.HTTPRequest

final class ReferrerRedirect(baseUrl: BaseUrl):

  private lazy val parsedBaseUrl = URL.parse(baseUrl.value)

  private val validCharsRegex = """^[\w-\.:/\?&=@#%\[\]\+~]+$""".r

  private val forbiddenRegexes = List(
    "^/(?:[a-z]{2,3}/)?(?:login|signup|mobile)/?$".r,
    "^/api/".r,
    "\\.(pgn|trf|csv|gif)$".r,
    "/export/".r,
    "/personal-data$".r
  )

  private def isForbiddenPath(path: String): Boolean =
    forbiddenRegexes.exists(_.findFirstIn(path).isDefined)

  // Check both relative and absolute return URLs after resolving the path.
  private[web] def valid(referrer: String): Option[ValidReferrer] =
    validCharsRegex
      .matches(referrer)
      .so:
        Try {
          URL.parse(parsedBaseUrl, referrer)
        }.toOption
          .filter(_.scheme == parsedBaseUrl.scheme)
          .filter(_.host == parsedBaseUrl.host)
          .filter(_.port == parsedBaseUrl.port)
          .filter(url => url.username == parsedBaseUrl.username && url.password == parsedBaseUrl.password)
          .filterNot(url => isForbiddenPath(url.path))
          .map(_.toString)
          .map(ValidReferrer(_))

  private def startsWithSingleSlash(path: String) = path.startsWith("/") && !path.startsWith("//")

  // A form can return to the current page, even a login page. Keep the original query and fragment.
  def safePathOr(raw: String, fallback: => Call): String =
    val safe = startsWithSingleSlash(raw) && Try(new URI(raw).getPath).toOption.exists: path =>
      startsWithSingleSlash(path) && !path.exists(c => c == '\\' || Character.isISOControl(c))
    if safe then raw else fallback.url

  def returnPath(method: String, path: String): Option[String] =
    Option.when(method == "GET" && startsWithSingleSlash(path) && valid(path).isDefined)(path)

  def fromReq(using RequestHeader): Option[ValidReferrer] =
    HTTPRequest.queryStringGet("referrer").flatMap(valid)
