package lila.msg

import java.io.ByteArrayOutputStream
import java.util.Locale
import play.shaded.ahc.io.netty.handler.codec.http.HttpHeaders
import play.shaded.ahc.org.asynchttpclient.{ AsyncHandler, HttpResponseBodyPart, HttpResponseStatus }
import play.shaded.ahc.org.asynchttpclient.AsyncHandler.State

private[msg] object PreviewResponse:
  enum Result:
    case Redirect(target: String)
    case Content(mime: String, bytes: Array[Byte])

  val maxBytes = 1024 * 1024
  private val redirectCodes = Set(301, 302, 303, 307, 308)
  private val imageTypes = Set("image/jpeg", "image/png", "image/webp", "image/gif")

/** AHC delivers chunks without buffering a whole response. Abort as soon as a response cannot be used. */
private[msg] final class PreviewResponse(image: Boolean) extends AsyncHandler[Option[PreviewResponse.Result]]:
  import PreviewResponse.*

  private val bytes = ByteArrayOutputStream()
  private var redirect = false
  private var location = Option.empty[String]
  private var mime = Option.empty[String]

  def onStatusReceived(status: HttpResponseStatus): State =
    redirect = redirectCodes(status.getStatusCode)
    if redirect || status.getStatusCode == 200 then State.CONTINUE else State.ABORT

  def onHeadersReceived(headers: HttpHeaders): State =
    if redirect then
      location = Option(headers.get("Location")).filter(_.nonEmpty)
      State.ABORT
    else
      val isInline = Option(headers.get("Content-Disposition"))
        .forall(_.takeWhile(_ != ';').trim.equalsIgnoreCase("inline"))
      val withinLimit =
        Option(headers.get("Content-Length")).forall(_.toLongOption.exists(n => n >= 0 && n <= maxBytes))
      mime = Option(headers.get("Content-Type"))
        .map(_.takeWhile(_ != ';').trim.toLowerCase(Locale.ROOT))
        .filter(t => imageTypes(t) || (!image && t == "text/html"))
        .filter(_ => isInline && withinLimit)
      if mime.isDefined then State.CONTINUE else State.ABORT

  def onBodyPartReceived(part: HttpResponseBodyPart): State =
    if mime.isEmpty || part.length() > maxBytes - bytes.size() then
      mime = None
      State.ABORT
    else
      bytes.writeBytes(part.getBodyPartBytes)
      State.CONTINUE

  def onCompleted(): Option[Result] =
    location
      .map(Result.Redirect.apply)
      .orElse:
        mime.filter(_ => bytes.size() > 0).map(Result.Content(_, bytes.toByteArray))

  def onThrowable(cause: Throwable): Unit = () // executeRequest completes its future with the error
