package lila.user

import lila.common.CryptoHash
import lila.core.AccountTitle
import reactivemongo.api.*
import reactivemongo.api.bson.*
import scalalib.ThreadLocalRandom
import scalalib.model.{ Days, LangTag }

import lila.core.LightUser
import lila.core.email.NormalizedEmailAddress
import lila.core.security.HashedPassword
import lila.core.user.{ Plan, PlayTime, Profile, TotpSecret, UserMark, RoleDbKey, KidMode }
import lila.core.userId.UserSearch
import lila.db.dsl.{ *, given }

enum RecoveryProof:
  case Issued(digest: String)
  case Legacy

  private[user] def selector(field: String): Bdoc = this match
    case Issued(digest) => $doc(field -> digest)
    case Legacy => $doc(field.$exists(false))

object RecoveryProof:
  // Missing means no modern link has ever been issued. Retiring a link must not
  // make a superseded legacy proof eligible again during the rollout.
  val retired = BSONNull

final class UserRepo(c: Coll)(using Executor) extends lila.core.user.UserRepo(c):

  import lila.user.BSONFields as F
  export lila.user.BSONHandlers.given

  private var systemUserSetup: Option[Funit] = None

  // The reserved ID is persisted in message threads and understood by installed clients.
  // Provision it without credentials; never replace or modify an existing account.
  def ensureSystemUser(): Funit = synchronized:
    systemUserSetup
      .filterNot(_.value.exists(_.isFailure))
      .getOrElse:
        val setup = coll.update
          .one(
            $id(UserId.lichess),
            $doc(
              "$setOnInsert" -> $doc(
                F.username -> UserName.lichess,
                F.count -> defaultCount,
                F.enabled -> true,
                F.createdAt -> nowInstant
              )
            ),
            upsert = true
          )
          .void
        systemUserSetup = Some(setup)
        setup

  private def recoverDeleted(user: Fu[Option[User]]): Fu[Option[User]] =
    user.recover:
      case _: reactivemongo.api.bson.exceptions.BSONValueNotFoundException => none

  def withColl[A](f: Coll => A): A = f(coll)

  def topNbGame(nb: Int): Fu[List[User]] =
    coll.find(enabledNoBotSelect ++ notLame).sort($sort.desc("count.game")).cursor[User]().list(nb)

  def countAll: Fu[Long] = coll.countAll

  def byId[U: UserIdOf](u: U): Fu[Option[User]] =
    u.id.noGhost.so:
      recoverDeleted:
        coll.byId[User](u.id)

  def byIds[U: UserIdOf](us: Iterable[U]): Fu[List[User]] =
    val ids = us.map(_.id).filter(_.noGhost)
    ids.nonEmpty.so(coll.byIds[User, UserId](ids))

  def byIdsSecondary(ids: Iterable[UserId]): Fu[List[User]] =
    coll.byIds[User, UserId](ids, _.sec)

  def enabledById[U: UserIdOf](u: U): Fu[Option[User]] =
    u.id.noGhost.so:
      recoverDeleted:
        coll.one[User](enabledSelect ++ $id(u.id))

  def recoverableById[U: UserIdOf](u: U): Fu[Option[User]] =
    u.id.noGhost.so:
      recoverDeleted:
        coll.one[User](recoverableSelect ++ $id(u.id))

  def enabledByIds[U: UserIdOf](us: Iterable[U]): Fu[List[User]] =
    val ids = us.map(_.id).filter(_.noGhost)
    coll.list[User](enabledSelect ++ $inIds(ids), _.sec)

  def byIdOrGhost(id: UserId): Fu[Option[Either[LightUser.Ghost, User]]] =
    if id.isGhost
    then fuccess(Left(LightUser.ghost).some)
    else
      coll.byId[User](id).map2(Right.apply).recover { case _: exceptions.BSONValueNotFoundException =>
        Left(LightUser.ghost).some
      }

  def confirmedMe(id: UserId): Fu[Option[Me]] =
    id.noGhost
      .so:
        recoverDeleted:
          coll.one[User](enabledSelect ++ $id(id) ++ $doc(F.mustConfirmEmail.$exists(false)))
      .dmap(Me.from(_))

  def me(id: UserId): Fu[Option[Me]] = enabledById(id).dmap(Me.from(_))
  def me[U: UserIdOf](u: U): Fu[Option[Me]] = me(u.id)

  def byEmail(email: NormalizedEmailAddress): Fu[Option[User]] = coll.one[User]($doc(F.email -> email))
  def byPrevEmail(
      email: NormalizedEmailAddress,
      readPref: ReadPref = _.sec
  ): Fu[List[User]] =
    coll.list[User]($doc(F.prevEmail -> email), readPref)

  def idByAnyEmail(emails: List[NormalizedEmailAddress]): Fu[Option[UserId]] =
    coll.primitiveOne[UserId](F.email.$in(emails), "_id")

  def countRecentByPrevEmail(email: NormalizedEmailAddress, since: Instant): Fu[Int] =
    coll.countSel($doc(F.prevEmail -> email, F.createdAt.$gt(since)))

  def pair(x: Option[UserId], y: Option[UserId]): Fu[(Option[User], Option[User])] =
    coll.byIds[User, UserId](List(x, y).flatten).map { users =>
      x.so(xx => users.find(_.id == xx)) ->
        y.so(yy => users.find(_.id == yy))
    }

  def pair(x: UserId, y: UserId): Fu[Option[(User, User)]] =
    coll.byIds[User, UserId](List(x, y)).map { users =>
      for
        xx <- users.find(_.id == x)
        yy <- users.find(_.id == y)
      yield xx -> yy
    }

  def lichessAnd(id: UserId): Future[Option[(User, User)]] = pair(UserId.lichess, id)

  def byOrderedIds(ids: Seq[UserId], readPref: ReadPref): Fu[List[User]] =
    coll.byOrderedIds[User, UserId](ids, readPref = readPref)(_.id)

  def usersFromSecondary(userIds: Seq[UserId]): Fu[List[User]] =
    byOrderedIds(userIds, _.sec)

  def optionsByIds(userIds: Seq[UserId]): Fu[List[Option[User]]] =
    coll.optionsByOrderedIds[User, UserId](userIds, readPref = _.sec)(_.id)

  def isEnabled(id: UserId): Fu[Boolean] =
    id.noGhost.so(coll.exists(enabledSelect ++ $id(id)))

  def disabledById(id: UserId): Fu[Option[User]] =
    id.noGhost.so(coll.one[User](disabledSelect ++ $id(id)))

  def usernameById(id: UserId): Fu[Option[UserName]] =
    coll.primitiveOne[UserName]($id(id), F.username)

  def usernamesByIds(ids: List[UserId]): Fu[List[UserName]] =
    coll.distinctEasy[UserName, List](F.username, $inIds(ids), _.sec)

  def createdAtById(id: UserId): Fu[Option[Instant]] =
    coll.primitiveOne[Instant]($id(id), F.createdAt)

  def orderByGameCount(u1: UserId, u2: UserId): Fu[Option[(UserId, UserId)]] =
    coll
      .find(
        $inIds(List(u1, u2)),
        $doc(s"${F.count}.game" -> true).some
      )
      .cursor[Bdoc]()
      .listAll()
      .map: docs =>
        docs
          .sortBy:
            _.child(F.count).flatMap(_.int("game"))
          .flatMap(_.getAsOpt[UserId]("_id")) match
          case List(u1, u2) => (u1, u2).some
          case _ => none

  def firstGetsWhite(u1: UserId, u2: UserId): Fu[Boolean] =
    coll
      .find($inIds(List(u1, u2)), $id(true).some)
      .sort($doc(F.colorIt -> 1))
      .one[Bdoc]
      .map:
        _.fold(ThreadLocalRandom.nextBoolean()): doc =>
          doc.string("_id") contains u1
      .addEffect: v =>
        val u1Color = Color.fromWhite(v)
        incColor(u1, u1Color)
        incColor(u2, !u1Color)

  def firstGetsWhite(u1O: Option[UserId], u2O: Option[UserId]): Fu[Boolean] =
    (u1O, u2O).mapN(firstGetsWhite) | fuccess(ThreadLocalRandom.nextBoolean())

  def incColor(userId: UserId, color: Color): Unit =
    coll
      .update(ordered = false, WriteConcern.Unacknowledged)
      .one(
        // limit to -3 <= colorIt <= 5 but set when undefined
        $id(userId) ++ $doc(F.colorIt -> $not(color.fold($gte(5), $lte(-3)))),
        $inc(F.colorIt -> color.fold(1, -1))
      )

  def mustPlayAsColor(userId: UserId): Fu[Option[Color]] =
    coll
      .primitiveOne[Int]($id(userId), F.colorIt)
      .map:
        _.flatMap: i =>
          if i > 2 then Color.black.some
          else if i < -2 then Color.white.some
          else none

  def requestPicture(id: UserId, picture: String): Funit =
    coll.update
      .one(
        $id(id) ++ enabledSelect ++ $doc("kid".$ne(true), "marks".$ne("troll")),
        $set("pendingPicture" -> picture)
      )
      .flatMap(r =>
        if r.n == 1 then funit else fufail(lila.core.security.SubmissionRejected("profilePictureUnavailable"))
      )

  def setProfile(id: UserId, profile: Profile): Funit =
    coll.updateField($id(id), F.profile, profile).void

  def setRealName(id: UserId, name: String): Funit =
    coll.updateField($id(id), s"${F.profile}.realName", name).void

  def realName(id: UserId): Fu[Option[String]] =
    coll
      .find($id(id) ++ enabledSelect, $doc(s"${F.profile}.realName" -> true).some)
      .one[Bdoc]
      .dmap(_.flatMap(_.getAsOpt[Bdoc](F.profile)).flatMap(_.getAsOpt[String]("realName")))

  def setUsernameCased(id: UserId, name: UserName): Funit =
    if id.is(name) then
      coll.update
        .one(
          $id(id) ++ F.changedCase.$exists(false),
          $set(F.username -> name.value, F.changedCase -> true)
        )
        .flatMap: result =>
          if result.n == 0 then fufail(s"You have already changed your username")
          else funit
    else fufail(s"Proposed username $name does not match old username $id")

  def setTitle(id: UserId, title: AccountTitle): Funit =
    coll.updateField($id(id), F.title, title).void

  def removeTitle(id: UserId): Funit =
    coll.unsetField($id(id), F.title).void

  def getPlayTime(id: UserId): Fu[Option[PlayTime]] =
    coll.primitiveOne[PlayTime]($id(id), F.playTime)

  val enabledSelect = $doc(F.enabled -> true)
  val disabledSelect = $doc(F.enabled -> false)
  private val notErased = $doc(F.deletedAt.$exists(false), s"${F.delete}.started".$exists(false))
  private val recoverableSelect = $doc(F.foreverClosed.$ne(true), F.delete.$exists(false), notErased)

  def canRecover(id: UserId): Fu[Boolean] = coll.exists($id(id) ++ recoverableSelect)

  def markSelect(mark: UserMark)(v: Boolean): Bdoc =
    if v then $doc(F.marks -> mark.key)
    else F.marks.$ne(mark.key)
  def engineSelect = markSelect(UserMark.engine)
  def trollSelect = markSelect(UserMark.troll)
  val lame = $doc(F.marks.$in(List(UserMark.engine, UserMark.boost)))
  val lameOrTroll = $doc(F.marks.$in(List(UserMark.engine, UserMark.boost, UserMark.troll)))
  val notLame = $doc(F.marks.$nin(List(UserMark.engine, UserMark.boost)))
  val enabledNoBotSelect = enabledSelect ++ $doc(F.title.$ne(AccountTitle.BOT))
  val patronSelect = $doc(s"${F.plan}.active" -> true)

  val sortCreatedAtDesc = $sort.desc(F.createdAt)

  def incNbGames(
      id: UserId,
      ranked: Boolean,
      result: Int,
      totalTime: Option[Int],
      tvTime: Option[Int],
      botVsHuman: Boolean
  ) =
    val incs: List[BSONElement] = List(
      "count.game".some,
      ranked.option("count.rated"),
      (result match
        case -1 => "count.loss".some
        case 1 => "count.win".some
        case 0 => "count.draw".some
        case _ => none
      )
    ).flatten.map(k => BSONElement(k, BSONInteger(1))) ::: List(
      totalTime.map(v => BSONElement(s"${F.playTime}.total", BSONInteger(v + 2))),
      tvTime.map(v => BSONElement(s"${F.playTime}.tv", BSONInteger(v + 2))),
      totalTime.ifTrue(botVsHuman).map(v => BSONElement(s"${F.playTime}.human", BSONInteger(v + 2)))
    ).flatten

    coll.update.one($id(id), $inc($doc(incs*)))

  def incToints(id: UserId, nb: Int): Funit = coll.update.one($id(id), $inc("toints" -> nb)).void

  def countFinishedGameInTransaction(
      id: UserId,
      ranked: Boolean,
      result: Int,
      db: reactivemongo.api.DB
  ): Funit =
    new UserRepo(db.collection(coll.name)).incNbGames(id, ranked, result, None, None, false).void
  def removeAllToints = coll.update.one($empty, $unset("toints"), multi = true)

  def create(
      name: UserName,
      passwordHash: Option[HashedPassword],
      email: EmailAddress,
      blind: Boolean,
      mustConfirmEmail: Boolean,
      lang: Option[LangTag] = None,
      kid: KidMode = KidMode.No,
      externalIdentity: Option[String] = None,
      flag: Option[lila.core.user.FlagCode] = None,
      picture: Option[lila.memo.ProfilePictureUpload] = None
  ): Fu[Option[User]] =
    exists(name).not.flatMapz:
      val doc = newUser(name, passwordHash, email, blind, mustConfirmEmail, lang, kid) ++
        ("len" -> BSONInteger(lila.core.UsernameRules.length(name.value))) ++
        externalIdentity.fold($empty)(key => $doc("externalLogins" -> List(key))) ++
        flag.fold($empty)(code => $doc(F.profile -> Profile(flag = Some(code))))
      val insert = picture match
        case None => coll.insert.one(doc).void
        case Some(upload) =>
          upload.stage(name.id): (db, id) =>
            val accounts: Coll = db.collection(coll.name)
            accounts.insert.one(doc ++ $doc("pendingPicture" -> id)).void
      (insert >> byId(name.id)).addEffect: created =>
        created.foreach: user =>
          lila.common.Bus.pub(
            lila.core.traffic.TrafficEvent(
              s"registration/${user.id.value}",
              "user.registered",
              user.createdAt,
              Some(user.id),
              dimensions = Map("language" -> lang.fold("unknown")(_.value))
            )
          )

  def exists[U: UserIdOf](u: U): Fu[Boolean] = coll.exists($id(u.id))
  def existsSec[U: UserIdOf](u: U): Fu[Boolean] = coll.secondary.exists($id(u.id))

  def filterExists(ids: Set[UserId]): Fu[List[UserId]] =
    coll.primitive[UserId]($inIds(ids), F.id)

  def userIdsLikeWithRole(text: UserSearch, role: RoleDbKey, max: Int = 10): Fu[List[UserId]] =
    userIdsLikeFilter(text, $doc(F.roles -> role), max)

  def userIdsLikeClosed(text: UserSearch, max: Int = 10): Fu[List[UserId]] =
    userIdsLikeFilter(text, $doc(F.enabled -> false), max)

  private[user] def userIdsLikeFilter(text: UserSearch, filter: Bdoc, max: Int): Fu[List[UserId]] =
    coll
      .find(
        $doc(F.id.$startsWith(text.value)) ++ enabledSelect ++ filter,
        $doc(F.id -> true).some
      )
      .sort($doc("len" -> 1))
      .cursor[Bdoc](ReadPref.sec)
      .list(max)
      .map:
        _.flatMap { _.getAsOpt[UserId](F.id) }

  def idLikeCanBeVeryExpensive(regex: String, closed: Boolean): Fu[List[User]] =
    coll.find(F.id.$regex(regex) ++ $doc(F.enabled -> !closed)).cursor[User](ReadPref.sec).list(200)

  private def setMark(mark: UserMark)(id: UserId, v: Boolean): Funit =
    coll.update.one($id(id), $addOrPull(F.marks, mark, v)).void

  def setEngine = setMark(UserMark.engine)
  def setBoost = setMark(UserMark.boost)
  def setTroll = setMark(UserMark.troll)
  def setIsolate = setMark(UserMark.isolate)
  def setReportban = setMark(UserMark.reportban)
  def setRankban = setMark(UserMark.rankban)
  def setArenaBan = setMark(UserMark.arenaban)
  def setPrizeban = setMark(UserMark.prizeban)
  def setAlt = setMark(UserMark.alt)

  private[user] def setKid(user: User, v: KidMode) = coll.updateField($id(user.id), F.kid, v).void

  def isKid[U: UserIdOf](u: U): Fu[KidMode] = KidMode.from:
    coll.exists($id(u.id) ++ $doc(F.kid -> true))

  def updateTroll(user: User) = setTroll(user.id, user.marks.troll)

  def filterLame(ids: Seq[UserId]): Fu[Set[UserId]] =
    coll.distinct[UserId, Set]("_id", Some($inIds(ids) ++ lame))

  def filterNotKid(ids: Seq[UserId]): Fu[Set[UserId]] =
    coll.distinct[UserId, Set]("_id", Some($inIds(ids) ++ $doc(F.kid.$ne(true))))

  def filterKid[U: UserIdOf](ids: Seq[U]): Fu[Set[UserId]] =
    coll.distinct[UserId, Set]("_id", Some($inIds(ids.map(_.id)) ++ $doc(F.kid.$eq(true))))

  def isTroll(id: UserId): Fu[Boolean] = coll.exists($id(id) ++ trollSelect(true))

  def isBot(id: UserId): Fu[Boolean] = coll.exists($id(id) ++ botSelect(true))

  def isAlt(id: UserId): Fu[Boolean] = coll.exists($id(id) ++ markSelect(UserMark.alt)(true))

  def isCreatedSince(id: UserId, since: Instant): Fu[Boolean] =
    coll.exists($id(id) ++ $doc(F.createdAt.$lt(since)))

  def setRoles(id: UserId, roles: List[RoleDbKey]): Funit =
    coll.updateOrUnsetField($id(id), F.roles, Option.when(roles.nonEmpty)(roles)).void

  def getRoles[U: UserIdOf](u: U): Fu[List[RoleDbKey]] =
    coll.primitiveOne[List[RoleDbKey]]($id(u.id), BSONFields.roles).dmap(_.orZero)

  def addPermission(id: UserId, perm: lila.core.perm.Permission): Funit =
    coll.update.one($id(id), $push(F.roles -> perm.dbKey)).void

  def accountAge(id: UserId): Fu[Days] =
    coll
      .primitiveOne[Instant]($id(id), F.createdAt)
      .map:
        _.fold(Days(0)): date =>
          Days(scalalib.time.daysBetween(date.withTimeAtStartOfDay, nowInstant.withTimeAtStartOfDay))

  def factorSelector(user: User): Bdoc =
    $id(user.id) ++ user.totpSecret.fold($doc(F.totpSecret.$exists(false)))(secret =>
      $doc(F.totpSecret -> secret.secret)
    )

  def disableTwoFactor(id: UserId, expected: Option[TotpSecret] = None) =
    coll.update.one(
      $id(id) ++ expected.fold($empty)(s => $doc(F.totpSecret -> s.secret)),
      $unset(F.totpSecret, F.totpLastPeriod, F.totpRecoveryCodes, F.totpAttempts)
    )

  def setupTwoFactor(id: UserId, totp: TotpSecret, period: Long, recoveryDigests: List[String]): Fu[Boolean] =
    coll.update
      .one(
        $id(id) ++ (F.totpSecret.$exists(false)),
        $set(F.totpSecret -> totp.secret, F.totpLastPeriod -> period, F.totpRecoveryCodes -> recoveryDigests)
      )
      .map(_.nModified == 1)

  // Only the request that transitions a disabled account may publish or log a reopening.
  def reopen(id: UserId, byModerator: Boolean): Fu[Boolean] =
    reopenMatching(id, $id(id) ++ (if byModerator then notErased else recoverableSelect))

  def reopenWithEmail(user: User, proof: RecoveryProof): Fu[Boolean] =
    reopenMatching(user.id, factorSelector(user) ++ recoverableSelect ++ proof.selector(F.reopenLink))

  private def reopenMatching(id: UserId, expected: Bdoc): Fu[Boolean] =
    val selector = expected ++ disabledSelect
    coll.update
      .one(
        selector,
        $set(
          F.enabled -> true,
          F.reopenLink -> RecoveryProof.retired,
          F.resetLink -> RecoveryProof.retired
        ) ++
          $unset(F.delete) ++ $pull(F.marks, UserMark.alt)
      )
      .flatMap: result =>
        if result.nModified == 0 then fuccess(false)
        else
          coll.update
            .one(
              $id(id) ++ enabledSelect ++ $doc(F.email.$exists(false)),
              $doc("$rename" -> $doc(F.prevEmail -> F.email))
            )
            .void
            .recover(lila.db.recoverDuplicateKey(_ => ()))
            .inject(true)

  def disable(user: User, keepEmail: Boolean, forever: Boolean): Funit =
    val sets = $doc(
      F.enabled -> false,
      F.resetLink -> RecoveryProof.retired,
      F.changeLink -> RecoveryProof.retired,
      F.reopenLink -> RecoveryProof.retired
    ) ++ forever.so($doc(F.foreverClosed -> true))
    val unsets = List(F.roles.some, keepEmail.option(F.mustConfirmEmail)).flatten
    coll.update
      .one(
        $id(user.id),
        $doc("$set" -> sets) ++
          $unset(unsets) ++
          keepEmail.not.so($doc("$rename" -> $doc(F.email -> F.prevEmail)))
      )
      .void

  object delete:

    private def pending = disabledSelect ++ $doc(
      s"${F.delete}.requested".$lt(nowInstant.minusDays(7)),
      s"${F.delete}.done" -> false
    ) ++ $or(
      $doc(s"${F.delete}.started".$exists(false)),
      $doc(s"${F.delete}.started".$lt(nowInstant.minusMinutes(10)))
    )

    // Claim only a still-disabled account. A concurrent moderator reopen either wins
    // before this write or can no longer match. Interrupted work becomes eligible again.
    def claimNextScheduled: Fu[Option[(User, UserDelete)]] =
      coll
        .findAndUpdateSimplified[Bdoc](
          pending,
          $set(s"${F.delete}.started" -> nowInstant),
          sort = Some($doc(s"${F.delete}.requested" -> 1))
        )
        .map2: doc =>
          userHandler.readTry(doc).get -> doc.getAsTry[UserDelete](F.delete).get

    def schedule(userId: UserId, request: UserDelete): Funit =
      // A previously retained moderation record can still receive a full erasure request.
      val eligible =
        if request.gdpr then $doc(s"${F.delete}.started".$exists(false))
        else notErased ++ $doc(s"${F.delete}.gdpr".$ne(true))
      coll.update
        .one($id(userId) ++ disabledSelect ++ eligible, $set(F.delete -> request))
        .flatMap: result =>
          if result.n == 1 || !request.gdpr then funit
          else fufail("Account state changed while scheduling erasure")

    def nowWithTosViolation(user: User) =
      import F.*
      val fields = List(
        profile,
        roles,
        toints,
        "time",
        kid,
        lang,
        title,
        plan,
        totpSecret,
        totpLastPeriod,
        totpRecoveryCodes,
        totpAttempts,
        loginLink,
        loginLinkFailures,
        resetLink,
        changeLink,
        reopenLink,
        changedCase,
        blind,
        salt,
        bpass,
        "externalLogins",
        "mustConfirmEmail",
        "picture",
        "pendingPicture",
        colorIt,
        F.foreverClosed,
        F.delete
      )
      coll.update
        .one(
          $id(user.id) ++ disabledSelect,
          $unset(fields) ++ $set(F.deletedAt -> nowInstant)
        )
        .void

    def nowFully(user: User): Funit =
      coll.update
        .one(
          $id(user.id) ++ disabledSelect,
          $doc("createdAt" -> user.createdAt, F.deletedAt -> nowInstant)
        )
        .void

  def getPasswordHash(id: UserId): Fu[Option[String]] =
    coll.primitiveOne[HashedPassword]($id(id), F.bpass).map2(p => CryptoHash.sha512(p.bytes))

  def blankPassword(id: UserId): Funit =
    coll.update
      .one(
        $id(id),
        $set(F.bpass -> HashedPassword(Array.empty), F.resetLink -> RecoveryProof.retired) ++ $unset(
          F.loginLink,
          F.loginLinkFailures
        )
      )
      .void

  // Issue by replacing one digest. Check the same proof in the final write after
  // any required second factor, so a preview never reserves or consumes a link.
  private def saveLink(expected: Bdoc, field: String, digest: String): Fu[Boolean] =
    coll.update.one(expected ++ recoverableSelect, $set(field -> digest)).map(_.n == 1)

  def saveResetLink(id: UserId, email: EmailAddress, digest: String): Fu[Boolean] =
    saveLink(registeredEmail(id, email), F.resetLink, digest)

  def saveChangeLink(id: UserId, digest: String): Fu[Boolean] =
    saveLink($id(id) ++ enabledSelect, F.changeLink, digest)

  def saveReopenLink(id: UserId, email: EmailAddress, digest: String): Fu[Boolean] =
    val address = $or(
      $doc(F.email -> email.normalize),
      $doc(F.email.$exists(false), F.prevEmail -> email.normalize)
    )
    saveLink($id(id) ++ disabledSelect ++ address, F.reopenLink, digest)

  private def linkUser(id: UserId, expected: Bdoc): Fu[Option[User]] =
    id.noGhost.so:
      recoverDeleted:
        coll.one[User]($id(id) ++ recoverableSelect ++ expected)

  def resetLinkUser(id: UserId, proof: RecoveryProof): Fu[Option[User]] =
    linkUser(id, proof.selector(F.resetLink))

  def changeLinkUser(id: UserId, proof: RecoveryProof): Fu[Option[User]] =
    linkUser(id, enabledSelect ++ proof.selector(F.changeLink))

  def reopenLinkUser(id: UserId, proof: RecoveryProof): Fu[Option[User]] =
    linkUser(id, disabledSelect ++ proof.selector(F.reopenLink))

  def resetLinkSelector(user: User, proof: RecoveryProof): Bdoc =
    factorSelector(user) ++ recoverableSelect ++ enabledSelect ++ proof.selector(F.resetLink)

  def consumeAppealLink(user: User, proof: RecoveryProof): Fu[Boolean] =
    coll.update
      .one(
        factorSelector(user) ++ recoverableSelect ++ disabledSelect ++ proof.selector(F.resetLink),
        $set(F.resetLink -> RecoveryProof.retired)
      )
      .map(_.nModified == 1)

  // Store only a digest. A newer link supersedes the previous link, and only
  // one confirmation can consume it even with concurrent requests.
  def saveLoginLink(id: UserId, email: EmailAddress, digest: String): Fu[Boolean] =
    coll.update
      .one(registeredEmail(id, email), $set(F.loginLink -> digest) ++ $unset(F.loginLinkFailures))
      .map(_.n == 1)

  def loginLinkUser(id: UserId, digest: String): Fu[Option[User]] =
    linkUser(id, $doc(F.loginLink -> digest))

  def consumeLoginLink(user: User, digest: String): Fu[Boolean] =
    coll.update
      .one(
        factorSelector(user) ++ recoverableSelect ++ $doc(F.loginLink -> digest),
        $unset(F.loginLink, F.loginLinkFailures)
      )
      .map(_.nModified == 1)

  def retryLoginLink(user: User, digest: String): Fu[Boolean] =
    // Four failed submissions may be retried. A fifth can only retire this same link.
    val link = factorSelector(user) ++ $doc(F.loginLink -> digest)
    coll.update
      .one(
        link ++ $or(F.loginLinkFailures.$exists(false), F.loginLinkFailures.$lt(4)),
        $inc(F.loginLinkFailures -> 1)
      )
      .flatMap: result =>
        if result.nModified == 1 then fuccess(true)
        else
          coll.update
            .one(link ++ $doc(F.loginLinkFailures -> 4), $unset(F.loginLink, F.loginLinkFailures))
            .inject(false)

  def confirmEmailChange(
      user: User,
      previous: Option[EmailAddress],
      next: EmailAddress,
      proof: RecoveryProof
  ): Fu[Boolean] =
    val expected = previous.fold($doc(F.email.$exists(false)))(registeredEmail(user.id, _))
    changeEmail(
      user.id,
      next,
      factorSelector(user) ++ enabledSelect ++ recoverableSelect ++ expected ++ proof.selector(F.changeLink)
    )

  def setEmail(id: UserId, email: EmailAddress): Funit =
    changeEmail(id, email, $id(id)).void

  def startEmailCorrection(id: UserId, email: EmailAddress, proof: String): Funit =
    coll.update.one(pendingEmail(id, email), $set(F.signupProof -> proof)).void

  private def registeredEmail(id: UserId, email: EmailAddress): Bdoc =
    val normalized = email.normalize
    $id(id) ++ $doc(F.email -> normalized) ++
      (if normalized.value == email.value then $doc(F.verbatimEmail.$exists(false))
       else $doc(F.verbatimEmail -> email))

  private def pendingEmail(id: UserId, email: EmailAddress): Bdoc =
    registeredEmail(id, email) ++ $doc(F.mustConfirmEmail.$exists(true))

  def pendingSignup(id: UserId, email: EmailAddress, proof: String): Fu[Option[User]] =
    coll.one[User](pendingEmail(id, email) ++ enabledSelect ++ $doc(F.signupProof -> proof))

  def correctEmail(id: UserId, old: EmailAddress, email: EmailAddress, proof: String): Fu[Boolean] =
    changeEmail(id, email, pendingEmail(id, old) ++ $doc(F.signupProof -> proof))

  private def changeEmail(id: UserId, email: EmailAddress, selector: Bdoc): Fu[Boolean] =
    val normalized = email.normalize
    val fields = $doc(
      F.email -> normalized,
      F.changeLink -> RecoveryProof.retired,
      F.resetLink -> RecoveryProof.retired,
      F.reopenLink -> RecoveryProof.retired
    )
    coll.update
      .one(
        selector,
        if email.value == normalized.value then
          $doc("$set" -> fields) ++ $unset(
            F.prevEmail,
            F.verbatimEmail,
            F.loginLink,
            F.loginLinkFailures,
            F.signupProof
          )
        else
          $doc("$set" -> (fields ++ $doc(F.verbatimEmail -> email))) ++ $unset(
            F.prevEmail,
            F.loginLink,
            F.loginLinkFailures,
            F.signupProof
          )
      )
      .map: result =>
        if result.n == 1 then lila.common.Bus.pub(lila.core.user.ChangeEmail(id, email))
        result.n == 1

  private[user] def anyEmail(doc: Bdoc): Option[EmailAddress] =
    doc.getAsOpt[EmailAddress](F.verbatimEmail).orElse(doc.getAsOpt[EmailAddress](F.email))

  private def anyEmailOrPrevious(doc: Bdoc): Option[EmailAddress] =
    anyEmail(doc).orElse(doc.getAsOpt[EmailAddress](F.prevEmail))

  def email(id: UserId): Fu[Option[EmailAddress]] =
    coll
      .find($id(id), $doc(F.email -> true, F.verbatimEmail -> true).some)
      .one[Bdoc]
      .mapz(anyEmail)

  def emailOrPrevious(id: UserId): Fu[Option[EmailAddress]] =
    coll
      .find($id(id), $doc(F.email -> true, F.verbatimEmail -> true, F.prevEmail -> true).some)
      .one[Bdoc]
      .mapz(anyEmailOrPrevious)

  def recoverableWithEmail(email: NormalizedEmailAddress): Fu[Option[(User, EmailAddress)]] =
    coll
      .find($doc(F.email -> email, recoverableSelect))
      .one[Bdoc]
      .map: maybeDoc =>
        for
          doc <- maybeDoc
          storedEmail <- anyEmail(doc)
          user <- summon[BSONHandler[User]].readOpt(doc)
        yield (user, storedEmail)

  def prevEmail(id: UserId): Fu[Option[EmailAddress]] =
    coll.primitiveOne[EmailAddress]($id(id), F.prevEmail)

  def currentOrPrevEmail(id: UserId): Fu[Option[EmailAddress]] =
    coll
      .find($id(id), $doc(F.email -> true, F.verbatimEmail -> true, F.prevEmail -> true).some)
      .one[Bdoc]
      .mapz: doc =>
        anyEmail(doc).orElse(doc.getAsOpt[EmailAddress](F.prevEmail))

  def emailMap(ids: List[UserId]): Fu[Map[UserId, EmailAddress]] =
    coll
      .find(
        $inIds(ids),
        $doc(F.verbatimEmail -> true, F.email -> true, F.prevEmail -> true).some
      )
      .cursor[Bdoc](ReadPref.sec)
      .listAll()
      .map: docs =>
        for
          doc <- docs
          email <- anyEmailOrPrevious(doc)
          id <- doc.getAsOpt[UserId](F.id)
        yield id -> email
      .dmap(_.toMap)

  def isManaged(id: UserId): Fu[Boolean] = email(id).dmap(_.exists(_.isNoReply))

  def botSelect(v: Boolean) =
    if v then $doc(F.title -> AccountTitle.BOT)
    else $doc(F.title -> $ne(AccountTitle.BOT))

  def botWithBioSelect = botSelect(true) ++ $doc(s"${F.profile}.bio" -> $exists(true))

  private[user] def botIds =
    coll.distinctEasy[UserId, Set]("_id", botSelect(true) ++ enabledSelect, _.sec)

  def getTitle(id: UserId): Fu[Option[AccountTitle]] = coll.primitiveOne[AccountTitle]($id(id), F.title)

  def hasTitle(id: UserId): Fu[Boolean] = getTitle(id).dmap(_.exists(AccountTitle.BOT != _))

  def setPlan(user: User, plan: Option[Plan]): Funit =
    coll.updateOrUnsetField($id(user.id), BSONFields.plan, plan).void

  // Read and write through the caller's transaction so payments and benefits commit together.
  def updatePlanInTransaction(id: UserId, db: DB)(f: Plan => Plan): Fu[(User, User)] =
    val transactional = new UserRepo(db.collection(coll.name))
    for
      before <- transactional.byId(id).orFail(s"Missing payment recipient $id")
      after = before.copy(plan = f(before.plan))
      _ <- transactional.setPlan(after, after.plan.some)
    yield before -> after

  def setSeenAt(id: UserId): Unit =
    coll.updateFieldUnchecked($id(id), F.seenAt, nowInstant)

  def setLang(user: User, lang: play.api.i18n.Lang) =
    coll.updateField($id(user.id), "lang", lang.code).void

  def langOf(id: UserId): Fu[Option[String]] = coll.primitiveOne[String]($id(id), "lang")

  def filterByEnabledPatrons(userIds: List[UserId]): Fu[Set[UserId]] =
    coll.distinctEasy[UserId, Set](F.id, $inIds(userIds) ++ enabledSelect ++ patronSelect, _.sec)

  def filterEnabled(userIds: Seq[UserId]): Fu[Set[UserId]] =
    coll.distinctEasy[UserId, Set](F.id, $inIds(userIds) ++ enabledSelect, _.sec)

  def filterDisabled(userIds: Iterable[UserId]): Fu[Set[UserId]] =
    userIds.nonEmpty.so:
      coll.distinctEasy[UserId, Set](F.id, $inIds(userIds) ++ disabledSelect, _.sec)

  def containsDisabled(userIds: Iterable[UserId]): Fu[Boolean] =
    userIds.nonEmpty.so:
      coll.secondary.exists($inIds(userIds) ++ disabledSelect)

  def userIdsWithRoles(roles: List[RoleDbKey]): Fu[Set[UserId]] =
    coll.distinctEasy[UserId, Set]("_id", $doc("roles".$in(roles)))

  def countEngines(userIds: List[UserId]): Fu[Int] =
    coll.secondary.countSel($inIds(userIds) ++ engineSelect(true))

  def filterEngines(userIds: Seq[UserId]): Fu[Set[UserId]] =
    coll.distinctEasy[UserId, Set](F.id, $inIds(userIds) ++ engineSelect(true), _.sec)

  def countLameOrTroll(userIds: List[UserId]): Fu[Int] =
    coll.secondary.countSel($inIds(userIds) ++ lameOrTroll)

  def containsEngine(userIds: List[UserId]): Fu[Boolean] =
    coll.exists($inIds(userIds) ++ engineSelect(true))

  def mustConfirmEmail(id: UserId): Fu[Boolean] =
    coll.exists($id(id) ++ $doc(F.mustConfirmEmail.$exists(true)))

  def setEmailConfirmed(id: UserId, expected: Option[EmailAddress] = None): Fu[Option[EmailAddress]] = for
    res <- coll.update.one(
      expected.fold($id(id) ++ $doc(F.mustConfirmEmail.$exists(true)))(pendingEmail(id, _)),
      $unset(F.mustConfirmEmail, F.signupProof)
    )
    email <- (res.nModified == 1).so(email(id))
  yield email

  def setFlair(user: User, flair: Option[Flair]): Funit =
    coll.updateOrUnsetField($id(user.id), F.flair, flair).void

  def unsetFlairs(all: Set[(UserId, Flair)]): Funit = all.nonEmpty.so:
    all.toList.sequentiallyVoid: (userId, flair) =>
      coll.unsetField($id(userId) ++ $doc(BSONFields.flair -> flair), BSONFields.flair)

  def unsetBio(id: UserId): Funit =
    coll.unsetField($id(id), s"${F.profile}.bio").void

  def byIdAs[A: BSONDocumentReader](id: String, proj: Bdoc): Fu[Option[A]] =
    coll.one[A]($id(id), proj)

  def closedFlags(user: User): Fu[Option[ClosedFlags]] =
    user.enabled.no.so:
      coll
        .find($id(user.id), $doc(F.foreverClosed -> true, F.deletedAt -> true).some)
        .one[Bdoc]
        .map2: doc =>
          ClosedFlags(doc.getAsOpt[Boolean](F.foreverClosed).contains(true), doc.contains(F.deletedAt))

  def filterClosedOrInactiveIds(since: Instant)(ids: Iterable[UserId]): Fu[List[UserId]] =
    coll.distinctEasy[UserId, List](F.id, $inIds(ids) ++ $or(disabledSelect, F.seenAt.$lt(since)), _.sec)

  def filterSeenSince(since: Instant)(ids: Iterable[UserId]): Fu[List[UserId]] =
    coll.distinctEasy[UserId, List](F.id, $inIds(ids) ++ F.seenAt.$gt(since), _.sec)

  private val defaultCount = lila.core.user.Count(0, 0, 0, 0, 0)

  private def newUser(
      name: UserName,
      passwordHash: Option[HashedPassword],
      email: EmailAddress,
      blind: Boolean,
      mustConfirmEmail: Boolean,
      lang: Option[LangTag],
      kid: KidMode
  ) =
    val normalizedEmail = email.normalize
    val now = nowInstant
    $doc(
      F.id -> name.id,
      F.username -> name.value,
      F.email -> normalizedEmail,
      F.mustConfirmEmail -> mustConfirmEmail.option(now),
      F.bpass -> passwordHash,
      F.count -> defaultCount,
      F.enabled -> true,
      F.createdAt -> now,
      F.seenAt -> now,
      F.playTime -> PlayTime(0, 0, none),
      F.lang -> lang
    ) ++ {
      (email.value != normalizedEmail.value).so($doc(F.verbatimEmail -> email))
    } ++ {
      blind.so($doc(F.blind -> true))
    } ++ {
      kid.yes.so($doc(F.kid -> kid))
    }
