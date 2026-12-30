package lila.challenge

import lila.common.Bus
import lila.core.i18n.LangPicker
import lila.core.challenge.PositiveEvent
import lila.core.socket.SendTo
import lila.memo.CacheApi.*

final class ChallengeApi(
    repo: ChallengeRepo,
    challengeMaker: ChallengeMaker,
    userApi: lila.core.user.UserApi,
    lightUserApi: lila.core.user.LightUserApi,
    joiner: ChallengeJoiner,
    jsonView: JsonView,
    gameRepo: lila.game.GameRepo,
    idGenerator: lila.game.IdGenerator,
    rematches: lila.game.Rematches,
    cacheApi: lila.memo.CacheApi,
    langPicker: LangPicker
)(using Executor, org.apache.pekko.actor.ActorSystem, Scheduler, lila.core.i18n.Translator):

  import Challenge.*

  def allFor(userId: UserId, max: Int = 50): Fu[AllChallenges] =
    createdByDestId(userId, max).zip(createdByChallengerId(userId)).dmap((AllChallenges.apply).tupled)

  def delayedCreate(c: Challenge): Fu[Option[() => Funit]] =
    isLimitedByMaxPlaying(c).not.map:
      _.option(() => doCreate(c))

  // returns boolean success
  def create(c: Challenge): Fu[Boolean] =
    delayedCreate(c).flatMapz: f =>
      for _ <- f() yield true

  def createOpen(config: lila.core.setup.OpenConfig)(using me: Option[Me]): Fu[Challenge] =
    for
      gameId <- idGenerator.game
      c = Challenge.make(
        gameId = gameId,
        variant = config.variant,
        gameVariant = config.gameVariant,
        initialFen = config.position,
        timeControl = Challenge.makeTimeControl(config.clock, config.days, config.moveTimeLimit),
        rated = config.rated,
        color = "random",
        challenger = Challenger.Open,
        destUser = none,
        rematchOf = none,
        name = config.name,
        openToUserIds = config.userIds,
        rules = config.rules,
        expiresAt = config.expiresAt,
        ruleset = config.effectiveRuleset
      )
      _ <- doCreate(c)
      _ = me.foreach(me => openCreatedBy.put(c.id, me))
    yield c

  private val openCreatedBy =
    cacheApi.notLoadingSync[ChallengeId, UserId](32, "challenge.open.by"):
      _.expireAfterWrite(1.hour).build()

  private def doCreate(c: Challenge) =
    for _ <- repo.insertIfMissing(c)
    yield
      uncacheAndNotify(c)
      Bus.pub(PositiveEvent.Create(c))

  def isOpenBy(id: ChallengeId, maker: User) = openCreatedBy.getIfPresent(id).contains(maker.id)

  export repo.byId

  def activeByIdFor(id: ChallengeId, dest: User): Future[Option[Challenge]] =
    repo.byIdFor(id, dest).dmap(_.filter(_.active))

  def activeByIdBy(id: ChallengeId, by: User | String): Future[Option[Challenge]] =
    for opt <- repo.byId(id)
    yield opt.filter: c =>
      c.active && (c.challenger, by).match
        case (Challenger.Registered(orig, _), user: User) if user.is(orig) => true
        case (Challenger.Open, user: User) if isOpenBy(id, user) => true
        case (Challenger.Anonymous(secret), anonSecret: String) if secret == anonSecret => true
        case _ => false

  val countInFor = cacheApi[UserId, Int](131_072, "challenge.countInFor"):
    _.expireAfterAccess(15.minutes).buildAsyncFuture(repo.countCreatedByDestId)

  def createdByChallengerId = repo.createdByChallengerId()

  def createdByDestId(userId: UserId, max: Int = 50) = countInFor
    .get(userId)
    .flatMap: nb =>
      if nb > 5 then repo.createdByPopularDestId(max)(userId)
      else repo.createdByDestId()(userId)

  // drop the cached offer id (as Rematcher.no does) so a new rematch challenge gets a fresh id
  private def dropRematchOffer(c: Challenge): Unit = c.rematchOf.foreach(rematches.drop)

  def cancel(c: Challenge) =
    repo
      .cancel(c)
      .map: changed =>
        if changed then
          dropRematchOffer(c)
          uncacheAndNotify(c)
          Bus.pub(NegativeEvent.Cancel(c.cancel))

  private def offline(c: Challenge) = repo.offline(c).map(changed => if changed then uncacheAndNotify(c))

  private[challenge] def ping(id: ChallengeId): Funit =
    repo
      .statusById(id)
      .flatMap:
        case Some(Status.Created) => repo.setSeen(id)
        case Some(Status.Offline) =>
          repo.setSeenAgain(id).flatMap(changed => changed.so(byId(id).map(_.foreach(uncacheAndNotify))))
        case _ => fuccess(socketReload(id))

  def keepAlive(id: ChallengeId, by: User | String): Funit =
    activeByIdBy(id, by).flatMapz(challenge => ping(challenge.id))

  def decline(c: Challenge, reason: Challenge.DeclineReason) =
    repo
      .decline(c, reason)
      .map: changed =>
        if changed then
          dropRematchOffer(c)
          uncacheAndNotify(c)
          Bus.pub(NegativeEvent.Decline(c.declineWith(reason)))

  private val acceptQueue = ChallengeApi.acceptQueue()

  def accept(
      c: Challenge,
      anonSecret: Option[String],
      requestedColor: Option[Color] = None
  )(using me: Option[Me]): FuRaise[String, Option[Pov]] =
    if c.canceled then "The challenge has been canceled.".raise
    else if c.declined then "The challenge has been declined.".raise
    else if !c.active || !c.expiresAt.isAfter(nowInstant) then "The challenge is no longer available.".raise
    else if me.exists(_.isBot) && !c.clock.map(_.config).forall(lila.core.game.isBotCompatible)
    then "Game incompatible with a BOT account".raise
    else if c.open.exists(!_.canJoin) || !c.isFor(anonSecret) ||
      (c.challengerIsOpen && me.isEmpty && anonSecret.isEmpty)
    then "The challenge is not for you to accept.".raise
    else if c.seatTaken(requestedColor) then "This seat has already been taken.".raise
    else
      acceptQueue(c.id):
        val withPerf = me
          .map(_.value)
          .traverse(userApi.withPerf(_, c.perfType, c.accountTrack))
        if c.challengerIsOpen then
          for
            player <- withPerf
            claimed <- repo.claim(c.setChallenger(player, anonSecret), c.joiningColor(requestedColor))
            _ <- raiseIf(!claimed)("The challenge is no longer available.")
          yield
            socketReload(c.id)
            none
        else
          for
            player <- withPerf
            pov <- joiner(c, player)
          yield
            uncacheAndNotify(c)
            Bus.pub(PositiveEvent.Accept(c, pov.game, player.map(_.id)))
            c.rematchOf.foreach: gameId =>
              Bus.pub(lila.game.actorApi.NotifyRematch(gameId, pov.game))
            pov.some

  def offerRematchForGame(game: Game, user: User): Fu[Boolean] =
    challengeMaker.makeRematchOf(game, user).flatMapz { challenge =>
      create(challenge).recover(lila.db.recoverDuplicateKey: _ =>
        logger.warn(s"${game.id} duplicate key ${challenge.id}")
        false)
    }

  def setDestUser(c: Challenge, u: User): Funit = for
    user <- userApi.withPerf(u, c.perfType, c.accountTrack)
    challenge = c.setDestUser(user)
    changed <- repo.retarget(c, Challenge.toRegistered(user))
  yield
    if changed then
      uncacheAndNotify(challenge)
      Bus.pub(lila.core.challenge.PositiveEvent.Create(challenge))

  def removeByUserId(userId: UserId): Funit =
    repo.allWithUserId(userId).flatMap(_.sequentiallyVoid(remove))

  def removeByGameId(gameId: GameId): Funit =
    repo.byId(gameId.into(ChallengeId)).flatMap(_.so(remove))

  private def isLimitedByMaxPlaying(c: Challenge) =
    c.clock.nonEmpty.so:
      c.userIds.existsM: userId =>
        gameRepo.countPlaying(userId).dmap(lila.core.game.maxPlaying <= _)

  private[challenge] def sweep: Funit = for
    unseen <- repo.realTimeUnseenSince(nowInstant.minusSeconds(20), max = 50)
    _ <- unseen.sequentiallyVoid(offline)
    expired <- repo.expired(50)
    _ <- expired.sequentiallyVoid(c =>
      repo.removeExpired(c.id).map(changed => if changed then uncacheAndNotify(c))
    )
  yield ()

  private def remove(c: Challenge) =
    for _ <- repo.remove(c.id) yield uncacheAndNotify(c)

  private def uncacheAndNotify(c: Challenge): Unit =
    c.destUserId.foreach(countInFor.invalidate)
    c.destUserId.foreach(notifyUser.apply)
    c.challengerUserId.foreach(notifyUser.apply)
    socketReload(c.id)

  private def socketReload(id: ChallengeId): Unit =
    socket.foreach(_.reload(id))

  private object notifyUser:
    private val throttler = new lila.common.EarlyMultiThrottler[UserId](logger)
    def apply(userId: UserId): Unit = throttler(userId, 3.seconds):
      for
        all <- allFor(userId)
        lang <- userApi.langOf(userId).map(langPicker.byStrOrDefault)
        _ <- lightUserApi.preloadMany(all.all.flatMap(_.userIds))
      yield
        given play.api.i18n.Lang = lang
        Bus.pub(SendTo(userId, lila.core.socket.makeMessage("challenges", jsonView(all))))

  // work around circular dependency
  private var socket: Option[ChallengeSocket] = None
  private[challenge] def registerSocket(s: ChallengeSocket) = socket = s.some

object ChallengeApi:
  // Bound local duplicate requests per invitation. MongoDB arbitrates across processes.
  private[challenge] def acceptQueue()(using Executor, Scheduler) =
    scalalib.actor.AsyncActorSequencers[ChallengeId](
      maxSize = Max(16),
      expiration = 5.minutes,
      timeout = 30.seconds,
      name = "challengeAccept",
      lila.mon.asyncActorMonitor.highCardinality
    )
