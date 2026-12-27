package lila.push

import java.net.{ InetAddress, UnknownHostException }
import java.util.concurrent.atomic.AtomicInteger
import com.typesafe.config.ConfigFactory
import play.api.Configuration
import play.api.libs.json.Json
import scala.concurrent.Await

class WebSubscriptionTest extends munit.FunSuite:
  private given Executor = scala.concurrent.ExecutionContext.global

  private val hosts = Configuration(
    ConfigFactory.parseString("""
      web {
        url = ""
        vapid_public_key = ""
        allowedHosts = [
          "fcm.googleapis.com", "*.push.services.mozilla.com", "*.push.apple.com",
          "*.notify.windows.com", "distributor.example"
        ]
      }
    """)
  ).get[WebPush.Config]("web").allowedHosts

  private val publicIp = InetAddress.getByAddress(Array[Byte](8, 8, 8, 8))
  private val localIp = InetAddress.getByAddress(Array[Byte](127, 0, 0, 1))
  private val sub = WebSubscription("https://fcm.googleapis.com/fcm/send/one", "AQID-_8", "BABC")

  private def read(validator: WebSubscription.Validator, data: WebSubscription) =
    val json = Json.obj(
      "endpoint" -> data.endpoint,
      "keys" -> Json.obj("auth" -> data.auth, "p256dh" -> data.p256dh)
    )
    Await.result(validator.read(json), 5.seconds)

  test("subscriptions preserve provider paths, queries, explicit HTTPS ports and configured distributors"):
    val validator = WebSubscription.Validator(hosts, _ => Array(publicIp))
    List(
      sub.endpoint,
      "https://FCM.googleapis.com:443/wp/another",
      "https://updates.push.services.mozilla.com/wpush/v2/opaque",
      "https://web.push.apple.com/opaque",
      "https://wns2-example.notify.windows.com/w/?token=one%2Btwo",
      "https://distributor.example/push/opaque",
      sub.endpoint + "a" * (2048 - sub.endpoint.length)
    ).foreach: endpoint =>
      val data = sub.copy(endpoint = endpoint)
      assertEquals(read(validator, data), Some(data))

  test("reject invalid URLs and keys before DNS"):
    val validator = WebSubscription.Validator(hosts, _ => fail("unexpected DNS lookup"))
    List(
      "http://127.0.0.1/push",
      "http://picfit:3001/push",
      "https://169.254.169.254/",
      "https://[::1]/",
      "https://other.example/push",
      "https://storage.googleapis.com/upload",
      "https://fcm.googleapis.com.example/push",
      "https://notpush.apple.com/push",
      "https://user@fcm.googleapis.com/push",
      "http://fcm.googleapis.com/push",
      "https://fcm.googleapis.com:8443/push",
      "https://fcm.googleapis.com:/push",
      sub.endpoint + "#fragment",
      sub.endpoint + "a" * (2049 - sub.endpoint.length)
    ).foreach: endpoint =>
      assertEquals(read(validator, sub.copy(endpoint = endpoint)), None)
    List("", "a", "a+b/", "YQ==", "aa aa", "A" * 260).foreach: key =>
      assertEquals(read(validator, sub.copy(auth = key)), None)
      assertEquals(read(validator, sub.copy(p256dh = key)), None)

  test("each lookup must return a nonempty, exclusively public answer"):
    List(Array.empty[InetAddress], Array(localIp), Array(publicIp, localIp)).foreach: addresses =>
      val validator = WebSubscription.Validator(hosts, _ => addresses)
      assertEquals(read(validator, sub), None)
    val unavailable = WebSubscription.Validator(hosts, _ => throw new UnknownHostException())
    assertEquals(read(unavailable, sub), None)

  test("a hostname accepted during registration must still be public at delivery"):
    val lookups = new AtomicInteger()
    val validator = WebSubscription.Validator(
      hosts,
      _ => if lookups.incrementAndGet() == 1 then Array(publicIp) else Array(localIp)
    )
    assertEquals(read(validator, sub), Some(sub))
    assertEquals(Await.result(validator.filter(List(sub)), 5.seconds), Nil)

  test("dispatch checks stored subscriptions again and resolves a host once per batch"):
    val lookups = new AtomicInteger()
    val validator = WebSubscription.Validator(
      hosts,
      host =>
        lookups.incrementAndGet()
        if host == "distributor.example" then Array(localIp) else Array(publicIp)
    )
    val other = sub.copy(endpoint = sub.endpoint + "-two")
    val batch = List(
      sub,
      sub.copy(endpoint = "https://distributor.example/push/one"),
      sub.copy(auth = "invalid!"),
      sub.copy(endpoint = "https://other.example/push"),
      other
    )
    assertEquals(Await.result(validator.filter(batch), 5.seconds), List(sub, other))
    assertEquals(lookups.get(), 2)
