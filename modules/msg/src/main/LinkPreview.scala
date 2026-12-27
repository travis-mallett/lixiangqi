package lila.msg

import java.net.{ Inet4Address, InetAddress, URI }
import java.util.Base64
import java.util.concurrent.Semaphore

import org.apache.pekko.actor.CoordinatedShutdown
import org.jsoup.Jsoup
import play.api.libs.json.*
import play.shaded.ahc.org.asynchttpclient.{
  DefaultAsyncHttpClient,
  DefaultAsyncHttpClientConfig,
  Request,
  RequestBuilder
}
import scala.concurrent.{ blocking, ExecutionContext, Future }
import scala.concurrent.duration.Deadline
import scala.jdk.FutureConverters.*
import scala.util.Try
import scala.util.control.NonFatal
import scalalib.future.FutureAfter

/** The composer fetches a snapshot. Displaying a received preview never contacts its publisher. */
object LinkPreview:
  private val maxConcurrent = 4
  private val timeout = 5.seconds
  private val excluded = Set(
    "debuglogs.org",
    "example",
    "example.com",
    "example.org",
    "example.net",
    "invalid",
    "localhost",
    "onion",
    "test",
    "local",
    "internal",
    "home.arpa"
  )

  def validUrl(raw: String): Boolean = Try(URI.create(raw)).toOption.exists: uri =>
    val host = Option(uri.getHost).getOrElse("").toLowerCase(java.util.Locale.ROOT)
    raw.length <= 2048 && uri.getScheme == "https" && uri.getUserInfo == null &&
    Set(-1, 443)(uri.getPort) && host.matches("[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.[a-z]{2,63}") &&
    !excluded.exists(s => host == s || host.endsWith("." + s)) &&
    !lila.core.security.SubmissionPolicy.blocked(raw)

  private[msg] def publicAddress(address: InetAddress): Boolean =
    address.isInstanceOf[Inet4Address] && lila.common.PublicAddress.allowed(address)

  private case class Page(uri: URI, mime: String, bytes: Array[Byte])
  private case class Snapshot(data: JsObject, thumbnail: Option[URI])
  private val empty = Snapshot(Json.obj(), None)

  private def encode(image: Page) =
    Json.obj("mime" -> image.mime, "data" -> Base64.getEncoder.encodeToString(image.bytes))

  def apply(shutdown: CoordinatedShutdown)(using Executor): LinkPreview =
    // This client only visits user-supplied URLs. Never share cookies, proxies or pooled connections.
    val config = new DefaultAsyncHttpClientConfig.Builder()
      .setIoThreadsCount(1)
      .setMaxConnections(maxConcurrent)
      .setMaxConnectionsPerHost(maxConcurrent)
      .setConnectTimeout(2500)
      .setReadTimeout(3000)
      .setMaxRequestRetry(0)
      .setFollowRedirect(false)
      .setKeepAlive(false)
      .setCookieStore(null)
      .setUseProxyProperties(false)
      .setUseProxySelector(false)
      .setCompressionEnforced(false)
      .build()
    val client = new DefaultAsyncHttpClient(config)
    lila.common.Lilakka.shutdown(shutdown, _.PhaseServiceStop, "Close the inbox preview client"): () =>
      Future(blocking(client.close()))
    new LinkPreview(
      host => Future(blocking(InetAddress.getAllByName(host)))(using ExecutionContext.global),
      (req, handler) => client.executeRequest(req, handler).toCompletableFuture.asScala
    )

final class LinkPreview private[msg] (
    resolve: String => Fu[Array[InetAddress]],
    send: (Request, PreviewResponse) => Fu[Option[PreviewResponse.Result]]
)(using Executor):
  import LinkPreview.*
  import PreviewResponse.Result.*

  private val slots = Semaphore(maxConcurrent)

  def apply(url: String, includeImage: Boolean)(using Scheduler): Fu[JsObject] =
    preview(url, includeImage, timeout.fromNow)

  private[msg] def preview(url: String, includeImage: Boolean, deadline: Deadline)(using
      FutureAfter
  ): Fu[JsObject] =
    if deadline.isOverdue() || !validUrl(url) || !slots.tryAcquire() then fuccess(empty.data)
    else
      val page = fetch(URI.create(url), image = false, deadline)
        .map(_.fold(empty)(snapshot(url, _, includeImage)))
      // The timeout reads only completed, validated metadata. A pending thumbnail never mutates it.
      def fallback = page.value.flatMap(_.toOption).fold(empty.data)(_.data)
      page
        .flatMap:
          case Snapshot(data, None) => fuccess(data)
          case Snapshot(data, Some(uri)) =>
            fetch(uri, image = true, deadline).map(_.fold(data)(image => data + ("image" -> encode(image))))
        .recover { case NonFatal(_) => fallback }
        // Hold the slot until the actual lookup or request finishes, even if the caller already returned.
        .andThen { case _ => slots.release() }
        .withTimeoutDefault(deadline.timeLeft, fallback)

  private def fetch(uri: URI, image: Boolean, deadline: Deadline, hopsLeft: Int = 5): Fu[Option[Page]] =
    if hopsLeft <= 0 || deadline.isOverdue() || !validUrl(uri.toASCIIString) then fuccess(None)
    else
      resolve(uri.getHost)
        .flatMap: addresses =>
          val millis = deadline.timeLeft.toMillis.toInt
          // Reject mixed public/private answers. Keep the original host for TLS and pin only a public IPv4.
          val pinned =
            addresses.find(publicAddress).filter(_ => addresses.forall(lila.common.PublicAddress.allowed))
          pinned match
            case Some(address) if millis > 0 =>
              val req = new RequestBuilder("GET")
                .setUrl(uri.toASCIIString)
                .setAddress(address)
                .setFollowRedirect(false)
                .setRequestTimeout(millis)
                .setHeader("User-Agent", "WhatsApp/2")
                .setHeader("Accept", if image then "image/*" else "text/html")
                .setHeader("Accept-Encoding", "identity")
                .build()
              send(req, new PreviewResponse(image)).flatMap:
                case Some(Redirect(target)) => fetch(uri.resolve(target), image, deadline, hopsLeft - 1)
                case Some(Content(mime, bytes)) if deadline.hasTimeLeft() =>
                  fuccess(Some(Page(uri, mime, bytes)))
                case _ => fuccess(None)
            case _ => fuccess(None)
        .recover { case NonFatal(_) => None }

  private def snapshot(url: String, page: Page, includeImage: Boolean): Snapshot =
    val (title, description, date, imageUrl) =
      if page.mime != "text/html" then
        val name = Option(page.uri.getPath).flatMap(_.split('/').lastOption).filter(_.nonEmpty)
        (name.getOrElse(page.uri.getHost).take(300), "", None, None)
      else
        val doc = Jsoup.parse(java.io.ByteArrayInputStream(page.bytes), null, page.uri.toString)
        def field(selector: String, attr: String) =
          Option(doc.selectFirst(selector)).map(_.attr(attr).trim).filter(_.nonEmpty)
        def og(keys: String*) =
          keys.iterator.flatMap(k => field(s"meta[property=$k]", "content")).nextOption()
        val title = og("og:title").getOrElse(doc.title()).take(300)
        val description =
          og("og:description").orElse(field("meta[name=description]", "content")).getOrElse("").take(1000)
        val date =
          og("og:modified_time", "article:modified_time", "og:published_time", "article:published_time")
            .flatMap(s => Try(java.time.Instant.parse(s).toEpochMilli).toOption)
            .filter(d => d > 0 && d < 32503680000000L)
        val image = og("og:image", "og:image:url")
          .orElse(
            List("apple-touch-icon", "apple-touch-icon-precomposed", "shortcut icon", "icon").iterator
              .flatMap(rel => field(s"""link[rel="$rel"]""", "href"))
              .nextOption()
          )
        (title, description, date, image)
    if title.isEmpty || lila.core.security.SubmissionPolicy.blocked(title + " " + description) then empty
    else
      val data = Json.obj(
        "url" -> url,
        "title" -> title,
        "description" -> description,
        "date" -> date,
        "image" -> Option.when(includeImage && page.mime != "text/html")(encode(page))
      )
      val thumbnail = imageUrl.filter(_ => includeImage).flatMap(src => Try(page.uri.resolve(src)).toOption)
      Snapshot(data, thumbnail)
