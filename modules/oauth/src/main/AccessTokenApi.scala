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

  private def createAndRotate(token: AccessToken): Fu[AccessToken] = for
    oldDocs <- coll
      .find($doc(F.userId -> token.userId, F.clientOrigin -> token.clientOrigin), $doc(F.id -> true).some)
      .sort($doc(F.usedAt -> -1, F.created -> -1))
      .skip(30)
      .cursor[Bdoc](ReadPref.sec)
      .listAll()
    oldIds = oldDocs.flatMap { _.getAsOpt[AccessTokenId](F.id) }
    _ <- oldIds.nonEmpty.so:
      coll.delete.one($doc(F.id.$in(oldIds))).map(_ => oldIds.foreach(onRevoke))
    _ <- coll.insert.one(token)
  yield
    lila.common.Bus.pub(AccessToken.Create(token))
    token

  def create(setup: OAuthTokenForm.Data, isStudent: Boolean)(using me: MyId, ua: UserAgent): Fu[AccessToken] =
    for
      noBot <- fuccess(isStudent) >>| userApi.isManaged(me)
      plain = Bearer.randomPersonal()
      token = AccessToken(
        id = AccessToken.idFrom(plain),
        plain = plain,
        userId = me,
        description = setup.description.some,
        created = nowInstant.some,
        scopes = TokenScopes:
          setup.scopes
            .flatMap(OAuthScope.byKey.get)
            .filterNot(_ == OAuthScope.Bot.Play && noBot)
            .filterNot(OAuthScope.concealedScopes)
            .toList
        ,
        clientOrigin = None,
        userAgent = ua.some,
        expires = None
      )
      res <- createAndRotate(token)
    yield res

  def create(granted: AccessTokenRequest.Granted)(using ua: UserAgent): Fu[AccessToken] =
    val plain = Bearer.random()
    createAndRotate:
      AccessToken(
        id = AccessToken.idFrom(plain),
        plain = plain,
        userId = granted.userId,
        description = None,
        created = nowInstant.some,
        scopes = granted.scopes,
        clientOrigin = granted.redirectUri.origin.some,
        userAgent = ua.some,
        expires = nowInstant.plusMonths(12).some
      )

  /** Called only after the first-party native credential/2FA checks. */
  def createMobile(user: User, kids: Boolean = false)(using ua: UserAgent): Fu[AccessToken] =
    val plain = Bearer.random()
    createAndRotate:
      AccessToken(
        id = AccessToken.idFrom(plain),
        plain = plain,
        userId = user.id,
        description = (if kids then "Xiangqi Kids" else "LiXiangQi mobile").some,
        created = nowInstant.some,
        scopes = TokenScopes(
          List(OAuthScope.Puzzle.Read, OAuthScope.Puzzle.Write) ++
            (if kids then List(OAuthScope.Kid.Enable, OAuthScope.Mobile.Play)
             else
               List(
                 OAuthScope.Mobile.Play,
                 OAuthScope.Mobile.OpeningTrainer,
                 OAuthScope.Mobile.Inbox,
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
        clientOrigin = Origin(if kids then "org.lixiangqi.kids://" else "org.lixiangqi.mobile://").some,
        userAgent = ua.some,
        expires = nowInstant.plusMonths(12).some
      )

  def adminChallengeTokens(
      setup: OAuthTokenForm.AdminChallengeTokensData,
      admin: User
  )(using ua: UserAgent): Fu[Map[UserId, AccessToken]] = for
    users <- userApi.enabledByIds(setup.usernames)
    scope = OAuthScope.Challenge.Write
    tokens <- users.sequentially: user =>
      coll
        .one[AccessToken]:
          $doc(
            F.userId -> user.id,
            F.clientOrigin -> setup.description,
            F.scopes -> scope.key
          )
        .getOrElse:
          val plain = Bearer.randomPersonal()
          createAndRotate:
            AccessToken(
              id = AccessToken.idFrom(plain),
              plain = plain,
              userId = user.id,
              description = s"Challenge admin: ${admin.username}".some,
              created = nowInstant.some,
              scopes = TokenScopes(List(scope)),
              clientOrigin = Origin(setup.description).some,
              userAgent = ua.some,
              expires = Some(nowInstant.plusMonths(6))
            )
        .map(user.id -> _)
  yield tokens.toMap

  def clasStudentToken(clasName: String, student: UserId)(using UserAgent): Fu[AccessToken] =
    given MyId = student.into(MyId)
    val scopes = OAuthScopes(List(OAuthScope.Team.Read, OAuthScope.Team.Write))
    findCompatiblePersonal(scopes).flatMap:
      _.filter(_.description.contains(clasName)) match
        case Some(token) => fuccess(token)
        case None =>
          create(
            OAuthTokenForm.Data(
              description = clasName,
              scopes = scopes.value.map(_.key)
            ),
            isStudent = true
          )

  def listPersonal(using me: MyId): Fu[List[AccessToken]] =
    coll
      .find:
        $doc(
          F.userId -> me,
          F.clientOrigin -> $exists(false)
        )
      .sort($sort.desc(F.created)) // c.f. isBrandNew
      .cursor[AccessToken]()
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

  def findCompatiblePersonal(scopes: OAuthScopes)(using me: MyId): Fu[Option[AccessToken]] =
    coll.one[AccessToken]:
      $doc(
        F.userId -> me,
        F.clientOrigin -> $exists(false),
        F.scopes.$all(scopes.value)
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

  def revokeById(id: AccessTokenId)(using me: MyId): Funit =
    for removed <- coll.delete.one($doc(F.id -> id, F.userId -> me))
    yield if removed.n > 0 then onRevoke(id)

  def revokeOtherMobileGrants(userId: UserId, keep: Option[AccessTokenId]): Funit =
    coll
      .find(AccessTokenApi.mobileGrants(userId, keep), Some($doc(F.id -> true)))
      .cursor[Bdoc](ReadPref.pri)
      .documentSource()
      .mapAsyncUnordered(4)(doc => revokeById(doc.getAsTry[AccessTokenId](F.id).get)(using userId.into(MyId)))
      .run()
      .void

  def revokeAllByUser(userId: UserId): Funit =
    coll
      .find($doc(F.userId -> userId))
      .cursor[AccessToken]()
      .documentSource()
      .mapAsyncUnordered(4)(token => revokeById(token.id)(using userId.into(MyId)))
      .run()
      .void

  def revokeByClientOrigin(clientOrigin: Origin)(using me: MyId): Funit =
    coll
      .find(
        $doc(
          F.userId -> me,
          F.clientOrigin -> clientOrigin
        )
      )
      .cursor[AccessToken]()
      .documentSource()
      .mapAsyncUnordered(4)(token => revokeById(token.id))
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
          revoke(token.plain).inject((token, scan.url).some)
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
