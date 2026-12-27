package lila.security

import play.api.libs.ws.DefaultBodyReadables.*
import play.api.libs.ws.StandaloneWSClient

import lila.common.CryptoHash
import lila.mon.extensions.*

opaque type IsPwned = Boolean
object IsPwned extends YesNo[IsPwned]

final class PwnedApi(ws: StandaloneWSClient, rangeUrl: String)(using Executor):

  def isPwned(pass: lila.core.security.ClearPassword): Fu[IsPwned] =
    rangeUrl.nonEmpty.so:
      val (prefix, suffix) = CryptoHash.sha1(pass.value).toUpperCase(java.util.Locale.ROOT).splitAt(5)
      val url = s"${rangeUrl}${prefix}"
      ws.url(url)
        .addHttpHeaders("Add-Padding" -> "true")
        .withRequestTimeout(1.second)
        .get()
        .map:
          case res if res.status == 200 =>
            IsPwned(
              res
                .body[String]
                .linesIterator
                .exists(line => CryptoHash.equal(suffix, line.takeWhile(_ != ':')))
            )
          case res =>
            logger.warn(s"Pwnd ${url} ${res.status} ${res.body[String].take(200)}")
            IsPwned(false)
        .monValue: result =>
          lila.mon.security.pwned.get(result.yes)
        .recoverDefault(IsPwned(false))
