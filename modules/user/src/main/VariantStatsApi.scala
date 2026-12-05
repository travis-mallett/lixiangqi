package lila.user

import reactivemongo.api.WriteConcern
import reactivemongo.api.bson.*

import lila.core.config.CollName
import lila.core.variantStats.{ Estimate, Participant, Result, Stats }
import lila.db.dsl.{ *, given }
import lila.rating.EstimatedElo
import lila.xiangqi.{ GameVariant, VariantPolicy }

/** Result ledger and materialized statistics commit together. The per-variant revision also serializes replay
  * with ordinary settlement across server processes. No bounded receipt arrays or per-move work.
  */
final class VariantStatsApi(db: lila.db.Db, users: UserRepo)(using Executor, Scheduler):
  import VariantStatsApi.*
  private val results = db(CollName("variant_result"))
  private val stats = db(CollName("variant_stats"))
  private val revisions = db(CollName("variant_estimate_state"))
  private val invalidations = db(CollName("variant_invalidation"))

  def recordDuel(game: lila.core.game.Game): Funit = duelResult(game).fold(funit)(record)

  def of(user: UserId): Fu[List[Stats]] =
    stats.find($doc("user" -> user)).cursor[Bdoc](ReadPref.sec).listAll().map(_.map(readStats))

  def leaders: Fu[List[(GameVariant, List[(lila.core.LightUser, Stats)])]] =
    VariantPolicy.catalogue.traverse: variant =>
      def page(skip: Int, found: List[(lila.core.LightUser, Stats)]): Fu[List[(lila.core.LightUser, Stats)]] =
        stats
          .find($doc("variant" -> variant.key, "games" -> $doc("$gt" -> 0)))
          .sort($doc("mean" -> -1, "user" -> 1))
          .skip(skip)
          .cursor[Bdoc](ReadPref.sec)
          .list(30)
          .flatMap: docs =>
            val rows = docs.map(readStats)
            users
              .byIdsSecondary(rows.map(_.userId))
              .flatMap: accounts =>
                val eligible = accounts.filter(u => u.rankable && !u.lame && u.noBot).mapBy(_.id)
                val next = found ++ rows.flatMap(s => eligible.get(s.userId).map(u => u.light -> s))
                if next.size >= 3 || docs.size < 30 then fuccess(next.take(3)) else page(skip + 30, next)
      page(0, Nil).map(variant -> _)

  def record(result: Result): Funit =
    transaction(result.variant): tx =>
      users
        .byIds(result.users)
        .flatMap: accounts =>
          val byId = accounts.mapBy(_.id)
          val eligibleUsers = accounts.filter(u => u.rankable && !u.lame && u.noBot).map(_.id).toSet
          val fact = result.copy(participants = result.participants.map: p =>
            p.copy(bot = p.bot || p.userId.flatMap(byId.get).exists(_.isBot)))
          val humans = fact.participants.filterNot(_.bot).flatMap(_.userId).filter(byId.contains).toList
          val eligible = fact.eligible && fact.users.forall(eligibleUsers.contains)
          val ledger: Coll = tx.collection(results.name)
          val output: Coll = tx.collection(stats.name)
          ledger
            .byId[Bdoc](resultKey(fact))
            .flatMap:
              case Some(_) => funit
              case None =>
                for
                  previous <- output
                    .find($inIds(humans.map(id => key(id, fact.variant))))
                    .cursor[Bdoc]()
                    .listAll()
                  before = previous.map(readStats).map(s => s.userId -> s).toMap
                  next = settle(fact, humans, before, eligibleUsers)
                  _ <- next.sequentiallyVoid: s =>
                    output.update.one($id(key(s.userId, fact.variant)), writeStats(s), upsert = true).void
                  _ <- ledger.insert.one(
                    writeResult(fact) ++ $doc(
                      "eligible" -> eligible,
                      "humans" -> humans,
                      "model" -> EstimatedElo.version
                    )
                  )
                yield ()

  /** Exceptional moderation work: recompute the affected populations, including downstream opponents. The
    * original result facts remain recoverable; an invalid result never becomes a rated loss.
    */
  def invalidate(user: UserId, deleted: Boolean = false): Funit =
    invalidations.update
      .one(
        $id(user),
        $inc("revision" -> 1) ++
          $doc("$max" -> $doc("deleted" -> (if deleted then 1 else 0))),
        upsert = true
      )
      .void >> recoverInvalidations()

  def recoverInvalidations(): Funit = invalidations
    .find($empty)
    .cursor[Bdoc]()
    .list(20)
    .flatMap:
      _.sequentiallyVoid: job =>
        val user = job.getAsOpt[UserId]("_id").get
        val revision = job.getAsOpt[Int]("revision").get
        performInvalidation(user, job.getAsOpt[Int]("deleted").contains(1)) >>
          invalidations.delete.one($id(user) ++ $doc("revision" -> revision)).void

  private def performInvalidation(user: UserId, deleted: Boolean): Funit =
    VariantPolicy.catalogue.sequentiallyVoid: variant =>
      transaction(variant): tx =>
        val ledger: Coll = tx.collection(results.name)
        val output: Coll = tx.collection(stats.name)
        for
          _ <- ledger.update.one(
            $doc("variant" -> variant.key, "users" -> user),
            $set("eligible" -> false),
            multi = true
          )
          events <- ledger
            .find($doc("variant" -> variant.key, "eligible" -> true))
            .sort($doc("at" -> 1, "_id" -> 1))
            .cursor[Bdoc]()
            .listAll()
          rebuilt = events.foldLeft(Map.empty[UserId, Estimate]): (state, doc) =>
            val fact = readResult(doc)
            val ids = fact.participants.map(_.userId.get)
            val next = EstimatedElo.update(
              ids.map(id => state.getOrElse(id, Estimate())),
              fact.participants.map(_.place)
            )
            state ++ ids.zip(next)
          _ <- output.update.one(
            $doc("variant" -> variant.key),
            $set("mean" -> 1500d, "deviation" -> 350d, "games" -> 0),
            multi = true
          )
          _ <- rebuilt.toList.sequentiallyVoid: (id, estimate) =>
            output.update
              .one(
                $id(key(id, variant)),
                $set("mean" -> estimate.mean, "deviation" -> estimate.deviation, "games" -> estimate.games)
              )
              .void
          _ <- output.update.one($id(key(user, variant)), $unset("bestBot")).void
          _ <-
            if deleted then
              output.delete.one($id(key(user, variant))).void >> ledger.update
                .one(
                  $doc("variant" -> variant.key, "users" -> user),
                  $doc(
                    "$unset" -> $doc("participants.$[person].user" -> true),
                    "$pull" -> $doc("users" -> user, "humans" -> user)
                  ),
                  upsert = false,
                  multi = true,
                  collation = None,
                  arrayFilters = Seq($doc("person.user" -> user))
                )
                .void
            else funit
        yield ()

  private def transaction(variant: GameVariant, attempts: Int = 10)(
      work: reactivemongo.api.DB => Funit
  ): Funit =
    revisions.db
      .startSession()
      .flatMap: session =>
        session
          .startTransaction(
            Some(WriteConcern(WriteConcern.Majority, j = true, fsync = false, wtimeout = Some(10000)))
          )
          .flatMap: tx =>
            val lock: Coll = tx.collection(revisions.name)
            lock.update
              .one(
                $id(variant.key),
                $inc("revision" -> 1) ++ $set("model" -> EstimatedElo.version),
                upsert = true
              )
              .flatMap(_ => work(tx))
              .flatMap(_ => tx.commitTransaction().void)
          .transformWith:
            case scala.util.Success(_) => session.endSession().void
            case scala.util.Failure(error) =>
              session
                .abortTransaction()
                .recover { case _ => session }
                .flatMap(_.endSession())
                .recover { case _ => session }
                .flatMap: _ =>
                  error match
                    case e: reactivemongo.core.errors.DatabaseException
                        if attempts > 1 && e.code.exists(Set(112, 251, 11000)) =>
                      // Conflicting completions must yield to the winning transaction before retrying.
                      val delay = (math.min(500, 20 * (1 << (10 - attempts))) +
                        java.util.concurrent.ThreadLocalRandom.current().nextInt(30)).millis
                      lila.common.LilaFuture.delay(delay)(transaction(variant, attempts - 1)(work))
                    case _ => fufail(error)

object VariantStatsApi:
  def resultKey(r: Result): String = s"${r.variant.key}/${r.id.value}"
  private[lila] def settle(
      fact: Result,
      humans: List[UserId],
      before: Map[UserId, Stats],
      eligibleUsers: Set[UserId]
  ): List[Stats] =
    val estimates = if fact.eligible && fact.users.forall(eligibleUsers.contains) then
      EstimatedElo
        .update(
          fact.participants.map(p => before.get(p.userId.get).fold(Estimate())(_.estimate)),
          fact.participants.map(_.place)
        )
        .zip(fact.participants)
        .map((estimate, p) => p.userId.get -> estimate)
        .toMap
    else Map.empty[UserId, Estimate]
    humans.map: id =>
      val old = before.getOrElse(id, Stats(id, fact.variant))
      fact.add(old, eligibleUsers).copy(estimate = estimates.getOrElse(id, old.estimate))
  def duelResult(game: lila.core.game.Game): Option[Result] =
    if !VariantPolicy.isCatalogue(
        game.nativeVariant
      ) || !game.finished || game.aborted || game.pgnImport.nonEmpty
    then None
    else
      Some(
        Result(
          game.id,
          game.nativeVariant,
          game.completedAt.getOrElse(game.movedAt),
          game.players.all.toVector.map(p =>
            Participant(
              p.userId,
              p.isAi,
              p.aiLevel,
              if game.drawn then 1.5d else if game.winnerColor.contains(p.color) then 1d else 2d
            )
          ),
          !game.fromPosition && game.nativeVariant.isStartingPosition(
            game.xiangqi.initialFen
          ) && game.xiangqi.ruleset == game.nativeVariant.defaultRuleset && game.metadata.rules.isEmpty,
          game.metadata.assisted || game.metadata.kidsBotAssisted,
          game.metadata.integrityVersion >= 1,
          game.playedPlies.value > 0,
          game.source.fold("")(_.name.toLowerCase)
        )
      )

  private[lila] def key(id: UserId, variant: GameVariant) = s"${id.value}/${variant.key}"
  private[lila] def readStats(d: Bdoc): Stats = Stats(
    d.getAsOpt[UserId]("user").get,
    GameVariant.fromKey(d.getAsOpt[String]("variant").get).toOption.get,
    d.getAsOpt[Int]("human").getOrElse(0),
    d.getAsOpt[Int]("computer").getOrElse(0),
    d.getAsOpt[Int]("mixed").getOrElse(0),
    d.getAsOpt[Int]("bestBot"),
    Estimate(
      d.getAsOpt[Double]("mean").getOrElse(1500d),
      d.getAsOpt[Double]("deviation").getOrElse(350d),
      d.getAsOpt[Int]("games").getOrElse(0)
    )
  )
  private[lila] def writeStats(s: Stats): Bdoc = $doc(
    "_id" -> key(s.userId, s.variant),
    "user" -> s.userId,
    "variant" -> s.variant.key,
    "human" -> s.human,
    "computer" -> s.computer,
    "mixed" -> s.mixed,
    "bestBot" -> s.bestBot,
    "mean" -> s.estimate.mean,
    "deviation" -> s.estimate.deviation,
    "games" -> s.estimate.games,
    "model" -> EstimatedElo.version
  )
  private[lila] def writeResult(r: Result): Bdoc = $doc(
    "_id" -> resultKey(r),
    "game" -> r.id,
    "variant" -> r.variant.key,
    "at" -> r.at,
    "users" -> r.users,
    "participants" -> r.participants.map(p =>
      $doc("user" -> p.userId, "bot" -> p.bot, "level" -> p.level, "place" -> p.place)
    ),
    "normalStart" -> r.normalStart,
    "assisted" -> r.assisted,
    "integrityKnown" -> r.integrityKnown,
    "played" -> r.played,
    "source" -> r.source
  )
  private[lila] def readResult(d: Bdoc): Result = Result(
    d.getAsOpt[GameId]("game").get,
    GameVariant.fromKey(d.getAsOpt[String]("variant").get).toOption.get,
    d.getAsOpt[Instant]("at").get,
    d.getAsOpt[Vector[Bdoc]]("participants")
      .get
      .map(p =>
        Participant(
          p.getAsOpt[UserId]("user"),
          p.getAsOpt[Boolean]("bot").get,
          p.getAsOpt[Int]("level"),
          p.getAsOpt[Double]("place").get
        )
      ),
    d.getAsOpt[Boolean]("normalStart").get,
    d.getAsOpt[Boolean]("assisted").get,
    d.getAsOpt[Boolean]("integrityKnown").get,
    d.getAsOpt[Boolean]("played").get,
    d.getAsOpt[String]("source").get
  )
