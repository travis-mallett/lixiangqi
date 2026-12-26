package lila.security

import play.api.http.HeaderNames
import play.api.mvc.RequestHeader

import lila.common.{ ClientName, HTTPRequest }
import lila.core.config.BaseUrl

/** Check the configured origin before restoring a browser identity. API actions authenticated solely by a
  * bearer grant have their own request path.
  */
final class CSRFRequestHandler(baseUrl: BaseUrl):
  private val expected = baseUrl.value.stripSuffix("/")

  def check(req: RequestHeader): Boolean =
    if HTTPRequest.isSafe(req) then true
    else
      val origins = req.headers.getAll(HeaderNames.ORIGIN)
      val sites = req.headers.getAll("Sec-Fetch-Site")
      // Each supplied signal must agree, including on XMLHttpRequest calls.
      val accepted = (origins, sites) match
        case (Seq(origin), Seq() | Seq("same-origin")) => expected.equalsIgnoreCase(origin)
        case (Seq(), Seq("same-origin")) => true
        case (Seq(), Seq()) => !req.headers.hasHeader(HeaderNames.COOKIE) && HTTPRequest.isXhr(req)
        case _ => false
      if !accepted then
        val reason = if origins.isEmpty && sites.isEmpty then "missingOrigin" else "forbidden"
        lila.mon.http.csrfError(reason, HTTPRequest.actionName(req), ClientName(req).toString).increment()
      accepted
