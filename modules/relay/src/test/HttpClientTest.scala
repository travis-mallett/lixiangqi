package lila.relay

import com.sun.net.httpserver.HttpServer
import java.io.IOException
import java.net.InetSocketAddress
import java.util.concurrent.{ CountDownLatch, TimeUnit }
import java.util.zip.GZIPOutputStream
import play.shaded.ahc.org.asynchttpclient.{
  DefaultAsyncHttpClient,
  DefaultAsyncHttpClientConfig,
  RequestBuilder
}
import scala.concurrent.Await

class HttpClientTest extends munit.FunSuite:

  private def fetch(gzip: Boolean, oversized: Boolean) =
    val release = new CountDownLatch(1)
    val server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0)
    val client = new DefaultAsyncHttpClient(
      new DefaultAsyncHttpClientConfig.Builder()
        .setIoThreadsCount(1)
        .setShutdownQuietPeriod(0)
        .setMaxRequestRetry(0)
        .setCompressionEnforced(true)
        .build()
    )
    try
      server.createContext(
        "/feed",
        exchange =>
          try
            exchange.getRequestBody.close()
            if gzip then exchange.getResponseHeaders.set("Content-Encoding", "gzip")
            exchange.sendResponseHeaders(200, 0)
            val stream = exchange.getResponseBody
            val out = if gzip then new GZIPOutputStream(stream, true) else stream
            val chunk = new Array[Byte](8192)
            for _ <- 0 until HttpClient.maxResponseBytes / chunk.length do out.write(chunk)
            if oversized then
              out.write(1)
              out.flush()
              // Only an early failure can finish the request before this response ends.
              release.await(20, TimeUnit.SECONDS)
            out.close()
          catch case _: IOException if oversized => () // The client cancelled the stream.
          finally exchange.close()
      )
      server.start()
      val request = new RequestBuilder("GET")
        .setUrl(s"http://127.0.0.1:${server.getAddress.getPort}/feed")
        .setRequestTimeout(10000)
        .build()
      Await.result(HttpClient.executeBounded(client, request), 15.seconds)
    finally
      release.countDown()
      server.stop(0)
      client.close()
      // close starts asynchronous shutdown. Finish it before sbt unloads the test classes.
      val _ = client.getEventLoopGroup().terminationFuture().get(10, TimeUnit.SECONDS)

  test("accept chunked and gzip-expanded responses at the exact byte limit"):
    for gzip <- List(false, true) do
      val response = fetch(gzip, oversized = false)
      assertEquals(response.bodyAsBytes.length, 8 * 1024 * 1024)

  test("abort oversized chunked and gzip-expanded responses without waiting for EOF"):
    for gzip <- List(false, true) do intercept[HttpClient.ResponseTooLarge](fetch(gzip, oversized = true))
