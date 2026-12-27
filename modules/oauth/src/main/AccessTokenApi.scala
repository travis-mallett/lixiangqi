package lila.oauth

import play.api.libs.json.*
import reactivemongo.api.bson.*
import reactivemongo.pekkostream.cursorProducer
import org.apache.pekko.stream.scaladsl.Source
import scalalib.net.{ Bearer, UserAgent }

import lila.common.Json.given
import lila.core.misc.oauth.{ AccessTokenId, TokenInvalidated, TokenRevoke }
import lila.core.net.Origin
import lila.db.dsl.{ *, given }

final class AccessTokenApi(
    coll: Coll,
    cacheApi: lila.memo.CacheApi,
    userApi: lila.core.user.UserApi
)(using Executor, org.apache.pekko.stream.Materializer):

  import OAuthScope.given
  import AccessToken.{ BSONFields as F, given }

  // Timed grants are collected by the expires index. Issuing a credential must never evict another session.
  private def issue(
      plain: Bearer,
      user: UserId,
      scopes: TokenScopes,
      description: Option[String],
      clientOrigin: Option[Origin],
      expires: Option[Instant]
  )(using ua: UserAgent): Fu[AccessToken.Created] =
    val token = AccessToken(
      id = AccessToken.idFrom(plain),
      userId = user,
      created = nowInstant.some,
      description = description,
      scopes = scopes,
      clientOrigin = clientOrigin,
      userAgent = ua.some,
      expires = expires
    )
    coll.insert
      .one(token)
      .map: _ =>
        lila.common.Bus.pub(AccessToken.Create(token))
        AccessToken.Created(token, plain)

  def create(setup: OAuthTokenForm.Data, isStudent: Boolean)(using
      me: MyId,
      ua: UserAgent
  ): Fu[AccessToken.Created] =
    (fuccess(isStudent) >>| userApi.isManaged(me)).flatMap: noBot =>
      val scopes = setup.scopes.flatMap(OAuthScope.byKey.get).filterNot(_ == OAuthScope.Bot.Play && noBot)
      issue(Bearer.randomPersonal(), me, TokenScopes(scopes), setup.description.some, None, None)

  def create(granted: AccessTokenRequest.Granted)(using UserAgent): Fu[AccessToken.Created] =
    issue(
      Bearer.random(),
      granted.userId,
      granted.scopes,
      None,
      granted.redirectUri.origin.some,
      nowInstant.plusMonths(12).some
    )

  /** Called only after the first-party native credential/2FA checks. */
  def createMobile(user: User, kids: Boolean = false)(using UserAgent): Fu[AccessToken.Created] =
    issue(
      Bearer.random(),
      user.id,
      scopes = TokenScopes(
        List(OAuthScope.Puzzle.Read, OAuthScope.Puzzle.Write) ++
          (if kids then List(OAuthScope.Kid.Enable, OAuthScope.Mobile.Play)
           else
             List(
               OAuthScope.Mobile.Play,
               OAuthScope.Mobile.OpeningTrainer,
               OAuthScope.Mobile.Inbox,
               OAuthScope.Note.Write,
               OAuthScope.Mobile.Forum,
               OAuthScope.Mobile.Notifications,
               OAuthScope.Mobile.Account,
               OAuthScope.Tournament.Write,
               OAuthScope.Follow.Read,
               OAuthScope.Follow.Write,
               OAuthScope.Preference.Read,
               OAuthScope.Preference.Write
             ) ++ Option.when(user.totpSecret.nonEmpty && lila.core.perm.Granter.of(_.ChatTimeout)(user))(
               OAuthScope.Mobile.ModerateGlobalChat
             ))
      ),
      description = (if kids then "Xiangqi Kids" else "LiXiangQi mobile").some,
      clientOrigin = Origin(if kids then "org.lixiangqi.kids://" else "org.lixiangqi.mobile://").some,
      expires = nowInstant.plusMonths(12).some
    )

  def adminChallengeTokens(
      setup: OAuthTokenForm.AdminChallengeTokensData,
      admin: User
  )(using UserAgent): Fu[Map[UserId, AccessToken.Created]] = for
    users <- userApi.enabledByIds(setup.usernames)
    tokens <- users.sequentially: user =>
      issue(
        Bearer.randomPersonal(),
        user.id,
        TokenScopes(List(OAuthScope.Challenge.Write)),
        s"Challenge admin: ${admin.username}".some,
        Origin(setup.description).some,
        nowInstant.plusMonths(6).some
      ).map(user.id -> _)
  yield tokens.toMap

  def clasStudentToken(clasName: String, student: UserId)(using UserAgent): Fu[AccessToken.Created] =
    issue(
      Bearer.randomPersonal(),
      student,
      TokenScopes(List(OAuthScope.Team.Read, OAuthScope.Team.Write)),
      clasName.some,
      None,
      nowInstant.plusMonths(12).some
    )

  def listPersonal(using me: MyId): Fu[List[AccessToken]] =
    coll
      .find:
        $doc(
          F.userId -> me,
          F.clientOrigin -> $exists(false)
        )
      .sort($sort.desc(F.created))
      .cursor[AccessToken](ReadPref.pri)
      .list(100)

  def modRelevantTokens(user: UserId): Fu[List[AccessToken]] =
    coll
      .aggregateList(30): framework =>
        import framework.*
        Match(
          $doc(
            F.userId -> user,
            F.scopes.$in(OAuthScope.relevantToMods.value.map(_.key)),
            F.usedAt.$exists(true)
          )
        ) -> List(
          Sort(Descending(F.usedAt)),
          Group(
            $doc(
              F.scopes -> s"$$${F.scopes}",
              F.description -> s"$$${F.description}",
              F.clientOrigin -> s"$$${F.clientOrigin}"
            )
          )("token" -> FirstField("$ROOT")),
          Sort(Descending(s"token.${F.usedAt}"))
        )
      .map(_.flatMap(_.getAsOpt[AccessToken]("token")))

  def countPersonal(using me: MyId): Fu[Int] =
    coll.countSel:
      $doc(
        F.userId -> me,
        F.clientOrigin -> $exists(false)
      )

  def listClients(limit: Int)(using me: MyId): Fu[List[AccessTokenApi.Client]] =
    coll
      .aggregateList(limit): framework =>
        import framework.*
        Match(
          $doc(
            F.userId -> me,
            F.clientOrigin -> $exists(true)
          )
        ) -> List(
          Unwind(path = F.scopes, includeArrayIndex = None, preserveNullAndEmptyArrays = Some(true)),
          GroupField(F.clientOrigin)(
            F.usedAt -> MaxField(F.usedAt),
            F.scopes -> AddFieldToSet(F.scopes)
          ),
          Sort(Descending(F.usedAt)),
          Limit(limit)
        )
      .map: docs =>
        for
          doc <- docs
          origin <- doc.getAsOpt[Origin]("_id")
          usedAt = doc.getAsOpt[Instant](F.usedAt)
          scopes <- doc.getAsOpt[List[OAuthScope]](F.scopes)(using collectionReader)
        yield AccessTokenApi.Client(origin, usedAt, scopes)

  def revokePersonal(id: AccessTokenId)(using me: MyId): Fu[Boolean] =
    coll.delete
      .one($doc(F.id -> id, F.userId -> me, F.clientOrigin -> $exists(false)))
      .map: removed =>
        if removed.n > 0 then onRevoke(id)
        removed.n > 0

  def revokeOtherMobileGrants(userId: UserId, keep: Option[AccessTokenId]): Funit =
    revokeGrants(userId, AccessTokenApi.mobileGrants(userId, keep))

  def revokeAllByUser(userId: UserId): Funit = revokeGrants(userId, $doc(F.userId -> userId))

  def revokeByClientOrigin(clientOrigin: Origin)(using me: MyId): Funit =
    revokeGrants(me, $doc(F.userId -> me, F.clientOrigin -> clientOrigin))

  private def revokeGrants(userId: UserId, selector: Bdoc): Funit =
    coll
      .find(selector, Some($doc(F.id -> true)))
      .cursor[Bdoc](ReadPref.pri)
      .documentSource()
      .mapAsyncUnordered(4): doc =>
        val id = doc.getAsTry[AccessTokenId](F.id).get
        for removed <- coll.delete.one($doc(F.id -> id, F.userId -> userId))
        yield if removed.n > 0 then onRevoke(id)
      .run()
      .void

  def userIdsByClientOrigin(clientOrigin: Origin): Source[UserId, ?] =
    coll
      .aggregateWith[Bdoc](readPreference = ReadPref.sec): framework =>
        import framework.*
        List(
          Match($doc(F.clientOrigin -> clientOrigin)),
          Group(BSONNull)("u" -> AddFieldToSet("userId")),
          Project($doc("_id" -> 0)),
          Unwind("u")
        )
      .documentSource()
      .mapConcat(_.getAsOpt[UserId]("u").toList)

  def recentlySeenUserIdsByClientOrigin(clientOrigin: Origin, since: Instant): Fu[List[UserId]] =
    coll
      .aggregateOne(readPref = _.sec): framework =>
        import framework.*
        Match($doc(F.clientOrigin -> clientOrigin) ++ F.usedAt.$gt(since)) -> List(
          Group(BSONNull)("u" -> AddFieldToSet("userId")),
          Project($doc("_id" -> 0))
        )
      .map:
        _.headOption.so(_.getAsOpt[List[UserId]]("u")).orZero

  def revoke(bearer: Bearer) =
    val id = AccessToken.idFromPresented(bearer)
    for removed <- coll.delete.one($id(id)) yield if removed.n > 0 then onRevoke(id)

  private[oauth] def get(bearer: Bearer) =
    accessTokenCache
      .get(AccessToken.idFrom(bearer))
      .map(_.filter(t => AccessToken.activeAt(t.expires, nowInstant)))

  // Read the grant associated with an already authorized request, including native AppAuth sessions.
  def authorizedOrigin(user: UserId, presented: Bearer): Fu[Option[Origin]] =
    get(AccessToken.splitSignedBearer(presented)._1)
      .map(_.filter(_.userId == user).flatMap(_.clientOrigin))

  // The request was authorized before reaching the stream handler. Recheck the stored token
  // after installing the revocation listener, and occasionally while the response stays open.
  def guardStream[T](bearer: Bearer, source: Source[T, ?]): Source[T, ?] =
    val id = AccessToken.idFromPresented(bearer)
    OAuthStream.protect(
      id,
      source,
      () =>
        coll.withReadPreference(ReadPref.pri).one[AccessToken.ForAuth]($id(id), AccessToken.forAuthProjection)
    )

  def test(bearers: List[Bearer]): Fu[Map[Bearer, Option[AccessToken]]] =
    coll
      .optionsByOrderedIds[AccessToken, AccessTokenId](
        bearers.map(AccessToken.idFrom),
        readPref = _.pri
      )(_.id)
      .flatMap: tokens =>
        userApi.filterDisabled(tokens.flatten.map(_.userId)).map { closedUserIds =>
          val now = nowInstant
          val openTokens = tokens.map(
            _.filter(token => !closedUserIds(token.userId) && AccessToken.activeAt(token.expires, now))
          )
          bearers.zip(openTokens).toMap
        }

  def secretScanning(scans: List[AccessTokenApi.GithubSecretScan]): Fu[List[(AccessToken, String)]] = for
    found <- test(scans.map(_.token))
    res <- scans.sequentially: scan =>
      val compromised = found.get(scan.token).flatten
      lila.mon.security.secretScanning(scan.`type`, scan.source, compromised.isDefined).increment()
      compromised match
        case Some(token) =>
          logger.info(s"github revoking exposed token for user ${token.userId}")
          revoke(scan.token).inject((token, scan.url).some)
        case None =>
          logger.info("github scan did not match an active token")
          fuccess(none)
  yield res.flatten

  private val accessTokenCache =
    cacheApi[AccessTokenId, Option[AccessToken.ForAuth]](16_384, "oauth.access_token"):
      _.expireAfterWrite(5.minutes).buildAsyncFuture(fetchAccessToken)

  lila.common.Bus.sub[TokenInvalidated]: event =>
    accessTokenCache.put(event.id, fuccess(none))
    OAuthStream.retire(event.id)

  private def fetchAccessToken(id: AccessTokenId): Fu[Option[AccessToken.ForAuth]] =
    coll.findAndUpdateSimplified[AccessToken.ForAuth](
      selector = $id(id),
      update = $set(F.usedAt -> nowInstant),
      fields = AccessToken.forAuthProjection.some
    )

  private def onRevoke(id: AccessTokenId): Unit =
    lila.common.Bus.pub(TokenInvalidated(id))
    lila.common.Bus.pub(TokenRevoke(id))

object AccessTokenApi:
  // Native password/Google grants and the two browser AppAuth redirect origins.
  private[oauth] def mobileGrants(user: UserId, keep: Option[AccessTokenId]): Bdoc =
    val origins = List("org.lixiangqi.mobile://", "com.lixiangqi.mobile://", "org.lixiangqi.kids://")
    $doc("userId" -> user, "clientOrigin".$in(origins)) ++ keep.so(id => $doc("_id".$ne(id)))

  case class Client(origin: Origin, usedAt: Option[Instant], scopes: List[OAuthScope])

  case class GithubSecretScan(token: Bearer, `type`: String, url: String, source: String)
  given Reads[GithubSecretScan] = Json.reads[GithubSecretScan]
