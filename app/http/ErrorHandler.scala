package lila.app
package http

import play.api.http.DefaultHttpErrorHandler
import play.api.mvc.*
import play.api.mvc.Results.*
import play.api.routing.*
import play.api.{ Configuration, Environment, UsefulException }

import lila.api.{ LoginContext, PageContext }
import lila.common.{ ClientName, HTTPRequest }

final class ErrorHandler(
    environment: Environment,
    config: Configuration,
    router: => Router,
    browserHeaders: => lila.web.BrowserHeaders,
    mainC: => controllers.Main,
    lobbyC: => controllers.Lobby
)(using Executor)
    extends DefaultHttpErrorHandler(environment, config, router.some)
    with lila.web.ResponseWriter:

  // Play's default log includes the full URI, which can identify a private mobile game seat.
  override def logServerError(req: RequestHeader, exception: UsefulException): Unit =
    loggerHttp.error(s"ERROR 500 ${req.method} ${HTTPRequest.actionName(req)}", exception)

  override def onServerError(request: RequestHeader, exception: Throwable): Fu[Result] =
    super.onServerError(request, exception).map(browserHeaders(_))

  override def onProdServerError(req: RequestHeader, exception: UsefulException) =
    Future {
      val actionName = HTTPRequest.actionName(req)
      lila.mon.http.errorCount(actionName, ClientName(req).name, req.method, 500).increment()
      if canShowErrorPage(req) then
        given PageContext = PageContext(
          lila.api.Context(req, lila.core.i18n.defaultLang, LoginContext.anon, lila.pref.Pref.default),
          lila.api.PageData.error(HTTPRequest.isSynchronousHttp(req).option(lila.ui.Nonce.random))
        )
        InternalServerError.rendered(views.base.page(views.site.ui.errorPage))
      else InternalServerError("Sorry, something went wrong.")
    }.recover { case scala.util.control.NonFatal(e) =>
      loggerHttp.error(s"""Error handler exception on "${exception.getMessage}\"""", e)
      InternalServerError("Sorry, something went very wrong.")
    }

  override def onClientError(request: RequestHeader, statusCode: Int, msg: String): Fu[Result] =
    clientError(request, statusCode, msg).map(browserHeaders(_))

  private def clientError(req: RequestHeader, statusCode: Int, msg: String): Fu[Result] =
    statusCode match
      case 400 | 404 if canShowErrorPage(req) => mainC.handlerNotFound(msg.nonEmptyOption)(using req)
      case 400 | 404 => fuccess(NotFound(s"$statusCode - ${msg.nonEmptyOption | "Resource not found"}"))
      case 403 => lobbyC.handleStatus(Results.Forbidden)(using req)
      case 413 => fuccess(Status(413)(play.api.libs.json.Json.obj("error" -> "fileTooLarge")))
      case _ if canShowErrorPage(req) => lobbyC.handleStatus(Results.BadRequest)(using req)
      case _ => fuccess(Results.BadRequest("Sorry, the request could not be processed"))

  private def canShowErrorPage(req: RequestHeader): Boolean =
    HTTPRequest.isSynchronousHttp(req) &&
      !HTTPRequest.hasFileExtension(req) &&
      req.attrs.contains(request.RequestAttrKey.Session)
