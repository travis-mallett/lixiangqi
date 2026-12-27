package lila.threeKingdoms

import scalalib.actor.AsyncActorSequencers
import reactivemongo.api.bson.*
import lila.db.dsl.{ *, given }

final case class KingdomChallenge(
    @Macros.Annotations.Key("_id") id: GameId,
    creator: UserId,
    users: Vector[UserId],
    accepted: Set[UserId],
    config: ClockConfig,
    createdAt: Instant,
    expiresAt: Instant,
    status: String = "pending",
    revision: Int = 0,
    notifyPending: Boolean = true,
    botLevel: Option[Int] = None,
    creatorSide: Option[Kingdom] = None,
    openSeek: Option[Boolean] = None,
    startingAt: Option[Instant] = None
):
  def claimSeat(user: UserId): KingdomChallenge =
    val humans = users :+ user
    copy(
      users = humans,
      accepted = accepted + user,
      revision = revision + 1,
      startingAt = Option.when(humans.size + botLevel.size == 3)(nowInstant),
      status = if humans.size + botLevel.size == 3 then "starting" else "pending"
    )

  def source = if openSeek.contains(true) then "seek" else "friend"

  def arrangeSeats[A](humans: Vector[A])(bot: Int => A): Vector[A] =
    val botSeat = Math.floorMod(id.value.hashCode, 3)
    val seats = botLevel.fold(humans)(level => humans.patch(botSeat, Vector(bot(level)), 0))
    creatorSide.fold(seats): kingdom =>
      val index = users.indexOf(creator)
      val from = if botLevel.isDefined && botSeat <= index then index + 1 else index
      val to = kingdom.ordinal
      seats.updated(to, seats(from)).updated(from, seats(to))

final class ChallengeApi private[threeKingdoms] (
    coll: Coll,
    maker: GameMaker,
    players: ChallengePlayers
)(using Executor, Scheduler):
  import BSONHandlers.given
  import players.allowed
  private val queue = AsyncActorSequencers[GameId](
    Max(16),
    5.minutes,
    10.seconds,
    "threeKingdoms.challenge",
    lila.mon.asyncActorMonitor.highCardinality
  )

  def byId(id: GameId): Fu[Option[KingdomChallenge]] = coll.byId[KingdomChallenge](id)
  def removeByUser(user: UserId): Funit =
    coll.update
      .one(
        $doc("users" -> user, "status" -> $doc("$in" -> List("pending", "starting"))),
        $set("status" -> "cancelled", "notifyPending" -> false) ++ $inc("revision" -> 1),
        multi = true
      )
      .void
  def forUser(user: UserId): Fu[List[KingdomChallenge]] =
    coll
      .find($doc("users" -> user, "status" -> "pending", "expiresAt" -> $doc("$gt" -> nowInstant)))
      .sort($sort.desc("createdAt"))
      .cursor[KingdomChallenge]()
      .list(20)

  def create(
      creator: UserId,
      opponents: Vector[UserId],
      config: ClockConfig,
      botLevel: Option[Int],
      creatorSide: Option[Kingdom] = None,
      publicSeek: Boolean = false
  ): Fu[Either[String, KingdomChallenge]] =
    val humans = opponents :+ creator
    if botLevel.exists(level => level < 1 || level > lila.xiangqi.GameVariant.ThreeKingdoms.maxBotLevel) then
      fuccess(Left("invalidLevel"))
    else if publicSeek && opponents.nonEmpty then fuccess(Left("invalidClock"))
    else if !publicSeek && (humans.size + botLevel.size != 3 || humans.distinct.size != humans.size) then
      fuccess(Left("chooseTwoDifferentPlayers"))
    else
      val id = GameId(scalalib.SecureRandom.nextString(GameId.size))
      val now = nowInstant
      val challenge = KingdomChallenge(
        id,
        creator,
        scala.util.Random.shuffle(humans),
        Set(creator),
        config,
        now,
        now.plusSeconds(if config.realTime then 600 else 14 * 86400),
        botLevel = botLevel,
        creatorSide =
          if publicSeek then creatorSide.orElse(Some(scala.util.Random.shuffle(Kingdom.values.toList).head))
          else creatorSide,
        openSeek = Option.when(publicSeek)(true),
        notifyPending = !publicSeek
      )
      allowed(challenge).flatMap:
        case false => fuccess(Left("challengeNotAllowed"))
        case true =>
          CreationLimits
            .challenge(coll, challenge)
            .flatMap:
              case false => fuccess(Left("challengeLimit"))
              case true if publicSeek => fuccess(Right(challenge))
              case true =>
                queue(id)(deliver(challenge))
                  .recover { case e =>
                    logger.error("Invitation delivery will be retried", e)
                  }
                  .inject(Right(challenge))

  def publicOffers(user: Option[UserId]): Fu[List[KingdomChallenge]] =
    val pending = $doc("openSeek" -> true, "status" -> "pending", "expiresAt" -> $doc("$gt" -> nowInstant))
    def list(selector: BSONDocument) = coll
      .find(pending ++ selector)
      .sort($sort.desc("createdAt"))
      .cursor[KingdomChallenge]()
      .list(50)
    user.fold(list($doc())): id =>
      list($doc("users" -> id)).zip(list($doc("users" -> $doc("$ne" -> id)))).map { case (mine, others) =>
        mine ++ others
      }

  def join(id: GameId, user: UserId): Fu[Either[String, KingdomChallenge]] = queue(id):
    byId(id).flatMap:
      case Some(c) if c.openSeek.contains(true) && c.status == "pending" && c.expiresAt.isAfter(nowInstant) =>
        if c.users.contains(user) then fuccess(Right(c))
        else
          val next = c.claimSeat(user)
          allowed(next).flatMap:
            case false => fuccess(Left("challengeNotAllowed"))
            case true =>
              coll.update
                .one($id(id) ++ $doc("revision" -> c.revision), next)
                .flatMap: result =>
                  if result.n != 1 then fuccess(Left("staleRevision"))
                  else if next.status == "starting" then start(next).map(Right(_))
                  else fuccess(Right(next))
      case _ => fuccess(Left("challengeUnavailable"))

  def answer(id: GameId, user: UserId, accept: Boolean): Fu[Either[String, KingdomChallenge]] = queue(id):
    byId(id).flatMap:
      case Some(c) if c.users.contains(user) && c.status == "started" => fuccess(Right(c))
      case Some(c) if c.users.contains(user) && c.status == "pending" && c.expiresAt.isAfter(nowInstant) =>
        (if accept then allowed(c) else fuTrue).flatMap: permitted =>
          val accepted = if accept && permitted then c.accepted + user else c.accepted
          val ready =
            accept && permitted && c.users.size + c.botLevel.size == 3 && c.users.forall(accepted.contains)
          val next = c.copy(
            accepted = accepted,
            startingAt = Option.when(ready)(nowInstant),
            revision = c.revision + 1,
            status = if !permitted then "cancelled"
            else if !accept then "declined"
            else if ready then "starting"
            else "pending"
          )
          coll.update
            .one($id(id) ++ $doc("revision" -> c.revision), next)
            .flatMap: result =>
              if result.n != 1 then fuccess(Left("staleRevision"))
              else
                players.markRead(user, id) >>
                  (if next.status == "starting" then start(next).map(Right(_)) else fuccess(Right(next)))
      case _ => fuccess(Left("challengeUnavailable"))

  private def starting(c: KingdomChallenge): Bdoc =
    $id(c.id) ++ $doc("revision" -> c.revision, "status" -> "starting")

  private def cancel(c: KingdomChallenge): Fu[KingdomChallenge] =
    val cancelled = c.copy(status = "cancelled", revision = c.revision + 1, notifyPending = false)
    coll.update.one(starting(c), cancelled).inject(cancelled)

  private def start(c: KingdomChallenge): Fu[KingdomChallenge] =
    if c.users.size + c.botLevel.size != 3 || c.users.distinct.size != c.users.size ||
      !c.users.contains(c.creator) || !c.users.forall(c.accepted.contains) ||
      c.botLevel.exists(n => n < 1 || n > lila.xiangqi.GameVariant.ThreeKingdoms.maxBotLevel)
    then cancel(c)
    else
      val expectedSeats = c.arrangeSeats(c.users.map(id => (Some(id): Option[UserId]) -> Option.empty[Int]))(
        level => None -> Some(level)
      )
      // A game already inserted before a crash wins even if the invitation has since expired.
      maker
        .existing(c.id)
        .flatMap:
          case Some(scala.util.Success(g))
              if g.seats.map(s => s.userId -> s.aiLevel) == expectedSeats &&
                g.source == c.source && g.clock.config == c.config && g.initial == Position.initial =>
            finishStart(c)
          case Some(_) => cancel(c)
          case None
              if !c.expiresAt
                .isAfter(nowInstant) || c.startingAt.exists(!_.isAfter(nowInstant.minusSeconds(120))) =>
            cancel(c)
          case None =>
            allowed(c).flatMap:
              case false => cancel(c)
              case true =>
                maker
                  .seats(c.users)
                  .flatMap(humans =>
                    maker.create(
                      c.arrangeSeats(humans)(level => Seat(None, Some(level))),
                      c.config,
                      c.source,
                      c.id
                    )
                  )
                  .flatMap(_ => finishStart(c))

  private def finishStart(c: KingdomChallenge): Fu[KingdomChallenge] =
    val started = c.copy(status = "started", revision = c.revision + 1, notifyPending = true)
    coll.update
      .one(starting(c), started)
      .flatMap: result =>
        if result.n == 0 then byId(c.id).orFail("Challenge no longer available")
        else
          deliver(started)
            .recover { case e => logger.error("Game-ready notification will be retried", e) }
            .inject(started)

  private def deliver(c: KingdomChallenge): Funit =
    players.notifyPlayers(c) >>
      coll.update.one($id(c.id) ++ $doc("revision" -> c.revision), $set("notifyPending" -> false)).void

  // Decode inside the per-document boundary. A malformed record must not fail cursor collection.
  private def recoverOne(row: Bdoc): Funit =
    val selector = $doc(
      "_id" -> row.get("_id").get,
      "status" -> row.get("status").get,
      "revision" -> row.get("revision").getOrElse($exists(false))
    )
    Future.unit
      .flatMap: _ =>
        scala.util.Try(summon[BSONDocumentReader[KingdomChallenge]].readTry(row)).flatten match
          case scala.util.Failure(_) =>
            val stop = if row.getAsOpt[String]("status").contains("starting") then
              $set(
                "status" -> "cancelled",
                "notifyPending" -> false,
                "revision" -> (row.int("revision").getOrElse(0) + 1)
              )
            else $set("notifyPending" -> false)
            coll.update.one(selector, stop).void
          case scala.util.Success(c) =>
            queue(c.id):
              byId(c.id).flatMap:
                case Some(current) if current.status == "starting" => start(current).void
                case Some(current)
                    if current.notifyPending && current.expiresAt.isAfter(nowInstant) &&
                      Set("pending", "started").contains(current.status) =>
                  deliver(current)
                case _ => funit
      .recoverWith:
        case scala.util.control.NonFatal(e) =>
          logger.error("Challenge recovery will retry this record", e)
          coll.update.one(selector, $set("recoveryAttempt" -> nowInstant)).void
      .recover:
        case scala.util.control.NonFatal(e) => logger.error("Could not record challenge retry", e)

  def recover(): Funit = coll
    .find(
      $or(
        $doc("status" -> "starting"),
        $doc(
          "status" -> $doc("$in" -> List("pending", "started")),
          "notifyPending" -> true,
          "expiresAt" -> $doc("$gt" -> nowInstant)
        )
      )
    )
    // Put transient failures behind work which has not yet had a chance to run.
    .sort($sort.asc("recoveryAttempt"))
    .cursor[Bdoc]()
    .list(20)
    .flatMap(_.traverse_(recoverOne))
