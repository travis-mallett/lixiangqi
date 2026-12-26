package lila.oauth

import reactivemongo.api.bson.*
import reactivemongo.api.bson.Macros.Annotations.Key
import com.roundeights.hasher.Algo
import scalalib.net.{ Bearer, UserAgent }

import lila.core.net.Origin
import lila.core.misc.oauth.AccessTokenId

case class AccessToken(
    @Key("_id") id: AccessTokenId,
    userId: UserId,
    created: Option[Instant],
    description: Option[String], // for personal access tokens
    @Key("used") usedAt: Option[Instant] = None,
    scopes: TokenScopes,
    clientOrigin: Option[Origin],
    userAgent: Option[UserAgent],
    expires: Option[Instant]
):
  def isBrandNew = created.exists(nowInstant.minusSeconds(5).isBefore)

  def isDangerous = scopes.intersects(OAuthScope.dangerList)

object AccessToken:

  case class ForAuth(
      userId: UserId,
      scopes: TokenScopes,
      tokenId: AccessTokenId,
      clientOrigin: Option[Origin],
      expires: Option[Instant]
  ):
    def show = s"$userId $scopes origin=$clientOrigin"

  final class Created private[oauth] (val token: AccessToken, val plain: Bearer)

  case class Create(token: AccessToken)

  object BSONFields:
    val id = "_id"
    val userId = "userId"
    val created = "created"
    val usedAt = "used"
    val scopes = "scopes"
    val clientOrigin = "clientOrigin"
    val description = "description"

  def activeAt(expires: Option[Instant], at: Instant): Boolean = expires.forall(_.isAfter(at))

  def splitSignedBearer(full: Bearer): (Bearer, Option[String]) = full.value.split(':') match
    case Array(bearer, signature) => Bearer(bearer) -> Some(signature)
    case _ => full -> None

  def idFromPresented(bearer: Bearer): AccessTokenId = idFrom(splitSignedBearer(bearer)._1)

  def idFrom(bearer: Bearer) = AccessTokenId(Algo.sha256(bearer.value).hex)

  import lila.db.dsl.{ *, given }
  import OAuthScope.given

  private[oauth] val forAuthProjection = $doc(
    BSONFields.userId -> true,
    BSONFields.scopes -> true,
    BSONFields.clientOrigin -> true,
    "expires" -> true
  )

  given BSONDocumentReader[ForAuth] = new:
    def readDocument(doc: BSONDocument) = for
      tokenId <- doc.getAsTry[AccessTokenId](BSONFields.id)
      userId <- doc.getAsTry[UserId](BSONFields.userId)
      scopes <- doc.getAsTry[TokenScopes](BSONFields.scopes)
      origin = doc.getAsOpt[Origin](BSONFields.clientOrigin)
    yield ForAuth(userId, effectiveScopes(origin, scopes), tokenId, origin, doc.getAsOpt[Instant]("expires"))

  // Existing adult app grants included player notes in the mobile inbox.
  // Keep those sessions working without giving that access to arbitrary inbox tokens.
  private[oauth] def effectiveScopes(origin: Option[Origin], scopes: TokenScopes): TokenScopes =
    if origin.exists(o => o.value == "org.lixiangqi.mobile://" || o.value == "com.lixiangqi.mobile://") &&
      scopes.has(_.Mobile.Inbox) && scopes.has(_.Mobile.Account) && !scopes.has(_.Note.Write)
    then TokenScopes(OAuthScope.Note.Write :: scopes.value)
    else scopes

  given BSONDocumentHandler[AccessToken] = Macros.handler
