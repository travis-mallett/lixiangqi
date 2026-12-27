package lila.msg

import java.net.InetAddress
import java.nio.ByteBuffer
import java.nio.charset.StandardCharsets.UTF_8
import play.api.libs.json.{ JsNull, JsObject, Json }
import play.shaded.ahc.io.netty.handler.codec.http.{ DefaultHttpResponse, HttpResponseStatus, HttpVersion }
import play.shaded.ahc.org.asynchttpclient.{ HttpResponseBodyPart, Request }
import play.shaded.ahc.org.asynchttpclient.AsyncHandler.State
import play.shaded.ahc.org.asynchttpclient.netty.NettyResponseStatus
import scala.concurrent.{ Await, ExecutionContext, Future, Promise }
import scala.concurrent.duration.Deadline
import scalalib.future.FutureAfter

class LinkPreviewTest extends munit.FunSuite:
  private given Executor = ExecutionContext.parasitic

  private def after(signal: Fu[Unit]): FutureAfter =
    [A] => (_: FiniteDuration) => (task: () => Fu[A]) => signal.flatMap(_ => task())

  private val url = "https://news.publisher.org/start"
  private val address = InetAddress.getByAddress(Array[Byte](1, 1, 1, 1))
  private val loopback = InetAddress.getByAddress(Array[Byte](127, 0, 0, 1))
  private val internal = InetAddress.getByAddress(Array[Byte](10, 0, 0, 2))
  private val html =
    """<title>Fallback</title>
      |<meta property="og:title" content="Tournament">
      |<meta property="og:description" content="Round one">
      |<meta property="article:published_time" content="2024-01-01T00:00:00Z">
      |<meta property="og:image" content="cover.png">""".stripMargin.getBytes(UTF_8)
  private val png = Array[Byte](1, 2, 3)

  private def run(
      lookup: String => Array[InetAddress] = _ => Array(address),
      images: Boolean = true,
      deadline: Deadline = 5.seconds.fromNow
  )(send: (Request, PreviewResponse) => Option[PreviewResponse.Result]): (JsObject, List[Request]) =
    val requests = List.newBuilder[Request]
    val client = new LinkPreview(
      host => fuccess(lookup(host)),
      (request, response) =>
        requests += request
        fuccess(send(request, response))
    )
    Await.result(client.preview(url, images, deadline)(using after(Future.never)), 10.seconds) -> requests
      .result()

  private class Chunk(data: Array[Byte]) extends HttpResponseBodyPart(false):
    def length(): Int = data.length
    def getBodyPartBytes(): Array[Byte] = data
    def getBodyByteBuffer(): ByteBuffer = ByteBuffer.wrap(data)

  private def respond(
      request: Request,
      handler: PreviewResponse,
      status: Int,
      headers: List[(String, String)],
      chunks: Array[Byte]*
  ): Option[PreviewResponse.Result] =
    val response = new DefaultHttpResponse(HttpVersion.HTTP_1_1, HttpResponseStatus.valueOf(status))
    headers.foreach((k, v) => response.headers().set(k, v))
    val start = handler.onStatusReceived(new NettyResponseStatus(request.getUri, response, null))
    if start == State.CONTINUE && handler.onHeadersReceived(response.headers()) == State.CONTINUE then
      chunks.iterator.map(data => handler.onBodyPartReceived(new Chunk(data))).find(_ == State.ABORT)
    handler.onCompleted()

  private def redirect(req: Request, handler: PreviewResponse, target: String) =
    respond(req, handler, 302, List("Location" -> target))

  test("redirects and OpenGraph images resolve again and pin the original TLS hostname to public IPv4"):
    val v6 = InetAddress.getByAddress(Array.fill[Byte](16)(42))
    val (data, requests) = run(lookup = _ => Array(v6, address)): (req, handler) =>
      req.getUri.getPath match
        case "/start" => redirect(req, handler, "/article/")
        case "/article/" =>
          respond(req, handler, 200, List("Content-Type" -> "Text/HTML; charset=utf-8"), html)
        case "/article/cover.png" => respond(req, handler, 200, List("Content-Type" -> "image/png"), png)
    assertEquals(requests.size, 3)
    requests.foreach: req =>
      assertEquals(req.getAddress, address)
      assertEquals(req.getUri.getHost, "news.publisher.org")
      assertEquals(req.getFollowRedirect, java.lang.Boolean.FALSE)
      assert(req.getRequestTimeout > 0 && req.getRequestTimeout <= 5000)
    assertEquals(requests.last.getHeaders.get("Accept"), "image/*")
    assertEquals(
      data,
      Json.obj(
        "url" -> url,
        "title" -> "Tournament",
        "description" -> "Round one",
        "date" -> 1704067200000L,
        "image" -> Json.obj("mime" -> "image/png", "data" -> "AQID")
      )
    )

  test("private, loopback, mixed and IPv6-only DNS answers are never dialed"):
    val v6 = InetAddress.getByAddress(Array.fill[Byte](16)(42))
    for ips <- List(Array(loopback), Array(internal), Array(address, internal), Array(v6)) do
      val (data, requests) = run(lookup = _ => ips)((_, _) => None)
      assertEquals(requests, Nil)
      assertEquals(data, Json.obj())

  test("a redirect cannot change scheme or use a private address on another lookup of the same host"):
    for target <- List(
        "http://news.publisher.org/plain",
        "https://127.0.0.1/",
        "/again",
        "https://other.publisher.org/"
      )
    do
      var lookups = 0
      val (data, requests) = run(lookup = _ =>
        lookups += 1
        Array(if lookups == 1 then address else loopback))((req, handler) => redirect(req, handler, target))
      assertEquals(data, Json.obj())
      assertEquals(requests.size, 1)
      assertEquals(lookups, if target == "/again" || target.contains("other.publisher") then 2 else 1)

  test("an optional thumbnail cannot redirect to a private address or discard valid page metadata"):
    def lookup(host: String) = Array(if host == "news.publisher.org" then address else internal)
    val (data, requests) = run(lookup = lookup): (req, handler) =>
      if req.getUri.getPath == "/start" then
        respond(req, handler, 200, List("Content-Type" -> "text/html"), html)
      else redirect(req, handler, "https://images.publisher.org/thumbnail")
    assertEquals(requests.map(_.getUri.getPath), List("/start", "/cover.png"))
    assertEquals((data \ "title").as[String], "Tournament")
    assertEquals((data \ "image").asOpt[JsObject], None)

  test("a slow thumbnail preserves the page at the deadline and occupies its slot until completion"):
    val alarm = Promise[Unit]()
    val thumbnail = Promise[Option[PreviewResponse.Result]]()
    var requests = 0
    val client = new LinkPreview(
      _ => fuccess(Array(address)),
      (req, handler) =>
        if req.getUri.getPath == "/start" then
          fuccess(respond(req, handler, 200, List("Content-Type" -> "text/html"), html))
        else
          requests += 1
          thumbnail.future
    )
    def plain =
      Await.result(client.preview(url, false, 5.seconds.fromNow)(using after(Future.never)), 1.second)
    val expected = Json.obj(
      "url" -> url,
      "title" -> "Tournament",
      "description" -> "Round one",
      "date" -> 1704067200000L,
      "image" -> JsNull
    )
    val pending = List.fill(4)(client.preview(url, true, 5.seconds.fromNow)(using after(alarm.future)))
    assertEquals(requests, 4)
    assert(pending.forall(!_.isCompleted))
    alarm.success(())
    pending.foreach(f => assertEquals(Await.result(f, 1.second), expected))
    assertEquals(plain, Json.obj())
    thumbnail.success(Some(PreviewResponse.Result.Content("image/png", png)))
    assertEquals(plain, expected)
    pending.foreach(f => assertEquals(Await.result(f, 1.second), expected))

  test("timing out during the first DNS lookup returns no unvalidated metadata"):
    val lookup = Promise[Array[InetAddress]]()
    val alarm = Promise[Unit]()
    val client = new LinkPreview(_ => lookup.future, (_, _) => fail("no address to contact"))
    val pending = client.preview(url, true, 5.seconds.fromNow)(using after(alarm.future))
    assert(!pending.isCompleted)
    alarm.success(())
    assertEquals(Await.result(pending, 1.second), Json.obj())
    lookup.success(Array.empty)

  test("the five-hop limit and total deadline also bound redirect loops"):
    val (data, requests) = run()((req, handler) => redirect(req, handler, "/again"))
    assertEquals(data, Json.obj())
    assertEquals(requests.size, 5)
    val budgets = requests.map(_.getRequestTimeout)
    assertEquals(budgets, budgets.sorted.reverse)
    assertEquals(run(deadline = Deadline.now - 1.second)((_, _) => None)._2, Nil)

  test(
    "oversized headers or chunked bodies discard the entire response, including an otherwise valid prefix"
  ):
    val limit = PreviewResponse.maxBytes
    val headers = List("Content-Type" -> "text/html")
    val declared = run(): (req, handler) =>
      respond(req, handler, 200, headers :+ ("Content-Length" -> (limit + 1).toString), html)
    assertEquals(declared._1, Json.obj())
    val padding = Array.fill[Byte](limit - html.length)(' '.toByte)
    val exact = run(images = false): (req, handler) =>
      respond(req, handler, 200, headers, html, padding)
    assertEquals((exact._1 \ "title").as[String], "Tournament")
    val chunked = run(): (req, handler) =>
      respond(req, handler, 200, headers, html, padding, Array[Byte](1))
    assertEquals(chunked._1, Json.obj())

  test("only HTML and supported inline images can supply a preview"):
    for headers <- List(
        List("Content-Type" -> "text/plain"),
        List("Content-Type" -> "text/html", "Content-Disposition" -> "attachment")
      )
    do assertEquals(run()((req, handler) => respond(req, handler, 200, headers, html))._1, Json.obj())
    val (data, requests) = run(images = false): (req, handler) =>
      respond(req, handler, 200, List("Content-Type" -> "text/html"), html)
    assertEquals(requests.size, 1)
    assertEquals((data \ "title").as[String], "Tournament")
    assertEquals((data \ "image").asOpt[JsObject], None)
    val (image, _) = run(): (req, handler) =>
      respond(req, handler, 200, List("Content-Type" -> "image/png"), png)
    assertEquals((image \ "image" \ "data").as[String], "AQID")
