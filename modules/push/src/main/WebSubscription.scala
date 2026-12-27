package lila.push

import java.net.{ InetAddress, URI, UnknownHostException }
import java.util.{ Base64, Locale }
import play.api.libs.json.*
import play.api.libs.functional.syntax.*
import reactivemongo.api.bson.{ Macros, BSONDocumentReader }
import scala.concurrent.{ blocking, ExecutionContext, Future }
import scala.util.Try

case class WebSubscription(
    endpoint: String,
    auth: String,
    p256dh: String
)

object WebSubscription:

  private val reads: Reads[WebSubscription] = (
    (__ \ "endpoint")
      .read[String]
      .and((__ \ "keys" \ "auth").read[String])
      .and((__ \ "keys" \ "p256dh").read[String])
  )(WebSubscription.apply)

  given webSubscriptionReader: BSONDocumentReader[WebSubscription] = Macros.reader[WebSubscription]

  private[push] final class Validator(
      allowedHosts: Seq[String],
      resolve: String => Array[InetAddress] = InetAddress.getAllByName
  )(using Executor):
    private val hosts = allowedHosts.map(_.toLowerCase(Locale.ROOT)).toSet

    private def allowed(host: String) =
      hosts(host) || hosts.exists(rule => rule.startsWith("*.") && host.endsWith(rule.drop(1)))

    private def validKey(key: String) =
      key.nonEmpty && key.length <= 256 && !key.contains('=') && Try(
        Base64.getUrlDecoder.decode(key)
      ).isSuccess

    private def destination(sub: WebSubscription): Option[String] =
      if sub.endpoint.length > 2048 || !validKey(sub.auth) || !validKey(sub.p256dh) then None
      else
        Try(new URI(sub.endpoint).parseServerAuthority()).toOption.flatMap: uri =>
          Option(uri.getHost)
            .map(_.toLowerCase(Locale.ROOT))
            .filter: host =>
              "https".equalsIgnoreCase(uri.getScheme) && uri.getRawUserInfo == null &&
                uri.getRawFragment == null && (uri.getPort == -1 || uri.getPort == 443) &&
                !uri.getRawAuthority.endsWith(":") && allowed(host)

    private def publicHost(host: String): Fu[Option[String]] =
      Future {
        val addresses = blocking(resolve(host))
        Option.when(addresses.nonEmpty && addresses.forall(lila.common.PublicAddress.allowed))(host)
      }(using ExecutionContext.global).recover:
        case _: UnknownHostException | _: SecurityException => None

    def read(json: JsValue): Fu[Option[WebSubscription]] =
      filter(reads.reads(json).asOpt.toList).map(_.headOption)

    // Resolve each approved host once per batch, including for subscriptions stored before a policy change.
    def filter(subscriptions: List[WebSubscription]): Fu[List[WebSubscription]] =
      val candidates = subscriptions.flatMap(sub => destination(sub).map(_ -> sub))
      candidates
        .map(_._1)
        .distinct
        .sequentially(publicHost)
        .map: checked =>
          val valid = checked.flatten.toSet
          candidates.collect { case (host, sub) if valid(host) => sub }
