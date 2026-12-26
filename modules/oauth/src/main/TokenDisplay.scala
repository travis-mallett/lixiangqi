package lila.oauth

import scalalib.SecureRandom

/** Carry a single newly issued personal token across the redirect to its owner's token list. */
final class TokenDisplay(cacheApi: lila.memo.CacheApi):
  private val pending = cacheApi.notLoadingSync[(UserId, String), AccessToken.Created](256, "oauth.display"):
    _.maximumSize(4096).expireAfterWrite(5.seconds).build()

  def remember(created: AccessToken.Created): String =
    val nonce = SecureRandom.nextString(32)
    pending.put((created.token.userId, nonce), created)
    nonce

  def take(nonce: String)(using me: MyId): Option[AccessToken.Created] =
    Option(pending.underlying.asMap().remove((me.userId, nonce))).filter(_.token.isBrandNew)
