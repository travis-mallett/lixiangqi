package lila.storm

import com.github.blemale.scaffeine.LoadingCache
import scalalib.ThreadLocalRandom

import lila.common.CryptoHash
import lila.common.Uptime
import lila.core.config.Secret
import lila.memo.CacheApi

final class StormSign(secret: Secret)(using Executor):

  private val store: LoadingCache[UserId, String] =
    CacheApi.scaffeine
      .expireAfterAccess(24.hours)
      .build(_ => ThreadLocalRandom.nextString(12))

  private val signer = CryptoHash.Hmac(secret.value)

  def getPrev(user: User): String = store.get(user.id)

  def check(user: User, signed: String): Boolean = signed != "undefined" && {
    val correct =
      !Uptime.startedSinceMinutes(5) || {
        signer.matchesSha1(store.get(user.id), signed)
      }
    if correct then store.put(user.id, signed)
    correct
  }
