package lila.security

import java.nio.charset.StandardCharsets.UTF_8
import java.security.MessageDigest
import java.util.HexFormat

import play.api.mvc.RequestHeader
import reactivemongo.pekkostream.{ PekkoStreamCursor, cursorProducer }
import reactivemongo.api.bson.{ BSONDocumentHandler, BSONDocumentReader, BSONNull, Macros }
import scalalib.net.UserAgent

import lila.common.HTTPRequest
import lila.core.id.SessionId
import lila.core.net.{ ApiVersion, IpAddress }
import lila.core.misc.oauth.AccessTokenId
import lila.core.security.{ FingerHash, WebSessionEviction }
import lila.core.socket.Sri
import lila.security.session.BrowserSession
import lila.db.dsl.{ *, given }

final class SessionStore(
    val coll: Coll,
    cacheApi: lila.memo.CacheApi,
    publishClosed: WebSessionEviction => Unit
)(using Executor):

  import SessionStore.*
  import FingerHash.given

  private val authCache = cacheApi.notLoading[String, Option[AuthInfo]](65_536, "security.session.info"):
    _.expireAfterWrite(5.minutes).buildAsync()

  def authInfo(id: SessionId): Fu[Option[AuthInfo]] =
    if !SessionStore.isSession(id) then fuccess(None)
    else
      authCache
        .getFuture(
          sessionDigest(id),
          _ => BrowserSession.read(coll, id.value).map2(session => AuthInfo(UserId(session.user), session))
        )
        .map(_.filter(_.session.active(nowInstant, staff = false)))

  private[security] def accept(id: SessionId, info: AuthInfo, staff: Boolean): Fu[Boolean] =
    val now = nowInstant
    if !info.session.active(now, staff) then fuccess(false)
    else if !info.session.needsRefresh(now) then fuccess(true)
    else
      info.session
        .refresh(coll, id.value, now)
        .map: accepted =>
          invalidate(WebSessionEviction.Session(sessionDigest(id)))
          accepted

  private[security] def invalidate(target: WebSessionEviction): Unit =
    val entries = authCache.underlying.asMap()
    target match
      case WebSessionEviction.Session(digest) =>
        val _ = entries.remove(digest)
      case WebSessionEviction.Owner(userId, keepDigest) =>
        entries.forEach: (key, pending) =>
          // An in-flight lookup has no known owner and must not repopulate an evicted entry.
          if !keepDigest.contains(key) && (!pending.isDone || pending.isCompletedExceptionally ||
              pending.getNow(None).exists(_.user == userId))
          then
            val _ = entries.remove(key, pending)

  private def closed(target: WebSessionEviction): Unit =
    invalidate(target)
    publishClosed(target)

  private[security] def save(
      isSignup: Boolean,
      userId: UserId,
      req: RequestHeader,
      apiVersion: Option[ApiVersion],
      fp: Option[FingerPrint],
      proxy: lila.core.security.IsProxy,
      pwned: IsPwned
  ): Fu[SessionId] =
    val sessionId = SessionId(scalalib.SecureRandom.nextString(22))
    val baseDoc = $doc(
      "user" -> userId,
      "ip" -> HTTPRequest.ipAddress(req),
      "ua" -> HTTPRequest.userAgent(req).some.filter(_ != UserAgent.zero)
    )
    val created = nowInstant
    val newDoc = baseDoc ++ $doc(
      "_id" -> sessionId,
      "date" -> created,
      "createdAt" -> created,
      "api" -> apiVersion, // lichobile
      "fp" -> fp.flatMap(lila.security.FingerHash.from),
      "proxy" -> proxy.yes.option(proxy),
      "pwned" -> pwned.yes.option(true)
    )
    val updateDb =
      if isSignup then
        val doc = newDoc ++ $doc("signup" -> true, "up" -> false)
        coll.insert.one(doc).void
      else
        val prevSelector = baseDoc ++ $doc("up" -> false, "signup".$ne(true))
        for
          _ <- coll.delete.one(prevSelector)
          doc = newDoc ++ $doc("up" -> true)
          _ <- coll.insert.one(doc)
        yield ()
    for _ <- updateDb yield sessionId

  private[security] def upsertOAuth(
      userId: UserId,
      tokenId: AccessTokenId,
      mobile: Option[lila.core.net.LichessMobileUa],
      req: RequestHeader
  ): Funit =
    val id = s"$oauthPrefix${tokenId.value.take(20)}"
    val ua = mobile
      .map(Mobile.LichessMobileUaTrim.write)
      .getOrElse(HTTPRequest.userAgent(req).value)
    coll.update
      .one(
        $id(id),
        $doc(
          "_id" -> id,
          "user" -> userId,
          "ip" -> HTTPRequest.ipAddress(req),
          "ua" -> ua,
          "date" -> nowInstant,
          "up" -> true,
          "fp" -> mobile.map(_.sri.value)
        ),
        upsert = true
      )
      .void

  def delete(sessionId: SessionId): Funit =
    for result <- coll.update.one($doc("_id" -> sessionId, "up" -> true), $set("up" -> false))
    yield if result.n > 0 then closed(WebSessionEviction.Session(sessionDigest(sessionId)))

  def closeUserAndSessionId(userId: UserId, sessionId: SessionId): Funit =
    for result <- coll.update.one(
        $doc("user" -> userId, "_id" -> sessionId, "up" -> true),
        $set("up" -> false)
      )
    yield if result.n > 0 then closed(WebSessionEviction.Session(sessionDigest(sessionId)))

  def closeUserExceptSessionId(userId: UserId, sessionId: SessionId): Funit =
    for result <- coll.update.one(
        $doc("user" -> userId, "_id" -> $ne(sessionId), "up" -> true),
        $set("up" -> false),
        multi = true
      )
    yield if result.n > 0 then closed(WebSessionEviction.Owner(userId, Some(sessionDigest(sessionId))))

  def closeAllSessionsOf(userId: UserId): Funit =
    for result <- coll.update.one(
        $doc("user" -> userId, "up" -> true),
        $set("up" -> false),
        multi = true
      )
    yield if result.n > 0 then closed(WebSessionEviction.Owner(userId, None))

  def deleteAllSessionsOf(userId: UserId): Funit =
    for result <- coll.delete.one($doc("user" -> userId))
    yield if result.n > 0 then closed(WebSessionEviction.Owner(userId, None))

  private given BSONDocumentHandler[UserSession] = Macros.handler[UserSession]
  def openSessions(userId: UserId, nb: Int): Fu[List[UserSession]] =
    coll
      .find($doc("user" -> userId, "up" -> true))
      .sort($doc("date" -> -1))
      .cursor[UserSession](ReadPref.sec)
      .list(nb)

  def allSessions(userId: UserId): PekkoStreamCursor[UserSession] =
    coll
      .find($doc("user" -> userId))
      .sort($doc("date" -> -1))
      .cursor[UserSession](ReadPref.sec)

  def setFingerPrint(id: SessionId, fp: FingerPrint): Fu[FingerHash] =
    lila.security.FingerHash.from(fp) match
      case None => fufail("Invalid session fingerprint")
      case Some(hash) =>
        for
          _ <- coll.updateField($id(id), "fp", hash)
          _ = invalidate(WebSessionEviction.Session(sessionDigest(id)))
        yield hash

  def chronoInfoByUser(user: User): Fu[List[Info]] =
    coll
      .find(
        $doc(
          "user" -> user.id,
          "date".$gt(nowInstant.minusYears(1))
        )
      )
      .sort($sort.desc("date"))
      .cursor[Info](ReadPref.sec)
      .list(1000)

  // remains of never-confirmed accounts that got cleaned up
  private[security] def deletePreviousSessions(user: User) =
    coll.delete.one($doc("user" -> user.id, "date".$lt(user.createdAt))).void

  private case class DedupInfo(_id: SessionId, ip: String, ua: String):
    def compositeKey = s"$ip $ua"
  private given BSONDocumentReader[DedupInfo] = Macros.reader

  def dedup(userId: UserId, keepSessionId: SessionId): Funit = for
    sessions <- coll
      .find($doc("user" -> userId, "up" -> true))
      .sort($doc("date" -> -1))
      .cursor[DedupInfo]()
      .list(1000)
    olds = sessions
      .groupBy(_.compositeKey)
      .view
      .values
      .flatMap(_.drop(1))
      .filter(_._id != keepSessionId)
      .map(_._id)
      .toList
    result <- coll.delete.one($inIds(olds))
  yield if result.n > 0 then olds.foreach(id => closed(WebSessionEviction.Session(sessionDigest(id))))

  def shareAnIpOrFp(users: PairOf[UserId]): Fu[Boolean] =
    SessionStore.shareAnIpOrFp(coll, users)

  private[security] def recentByIpExists(ip: IpAddress, since: FiniteDuration): Fu[Boolean] =
    coll.secondary.exists:
      $doc("ip" -> ip, "date" -> $gt(nowInstant.minusMinutes(since.toMinutes.toInt)))

  private[security] def recentByPrintExists(fp: FingerPrint): Fu[Boolean] =
    lila.security.FingerHash.from(fp).so { hash =>
      coll.secondary.exists:
        $doc("fp" -> hash, "date" -> $gt(nowInstant.minusDays(7)))
    }

object SessionStore:
  private val oauthPrefix = "TOK-"
  private[security] def isSession(id: SessionId): Boolean = !id.value.startsWith(oauthPrefix)

  private def sessionDigest(id: SessionId): String =
    HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(id.value.getBytes(UTF_8)))

  def shareAnIpOrFp(coll: Coll, users: PairOf[UserId])(using Executor): Fu[Boolean] =
    coll.aggregateExists(_.sec): framework =>
      import framework.*
      Match($doc("user".$in(users.asList))) -> List(
        Limit(500),
        Project(
          $doc(
            "_id" -> false,
            "user" -> true,
            "x" -> $arr("$ip", "$fp")
          )
        ),
        UnwindField("x"),
        GroupField("x")("users" -> AddFieldToSet("user")),
        Match(
          $doc(
            "_id".$ne(BSONNull),
            "users.1".$exists(true)
          )
        ),
        Limit(1)
      )

  case class Info(ip: IpAddress, ua: UserAgent, fp: Option[FingerHash], date: Instant):
    def datedIp = Dated(ip, date)
    def datedFp = fp.map { Dated(_, date) }
    def datedUa = Dated(ua, date)

  given BSONDocumentReader[Info] = Macros.reader[Info]
