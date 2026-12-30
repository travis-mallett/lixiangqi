package lila.swiss

import reactivemongo.api.DB
import lila.db.Transaction
import lila.db.dsl.{ *, given }

/** nextRoundAt on the last round is the existing scheduler's durable retry ticket. Keep transactions small:
  * no score calculation, cache hydration or delivery inside.
  */
private[swiss] final class SwissFinishStore(mongo: SwissMongo)(using Executor, Scheduler):
  import BsonHandlers.given

  private def active(s: Swiss) =
    val ticket = s.nextRoundAt.fold($doc("nextRoundAt".$exists(false)))(at => $doc("nextRoundAt" -> at))
    $id(s.id) ++ $doc("round" -> s.round, "finishedAt".$exists(false)) ++ ticket

  private def pending(s: Swiss) =
    $set("settings.n" -> s.round.value, "nbOngoing" -> 0, "nextRoundAt" -> nowInstant.plusSeconds(15))

  private def transaction[A](run: DB => Fu[A]): Fu[A] =
    Transaction(mongo.swiss.db, 5.seconds)(run)

  // All final results write the same event, even if its counter is stale. This
  // forces overlapping transactions to retry against the winning snapshot.
  // None means duplicate. Some(0) owns the durable completion ticket.
  def recordFinal(
      s: Swiss,
      id: GameId,
      status: SwissPairing.Status,
      absent: Option[UserId]
  ): Fu[Option[Int]] =
    transaction[Option[Int]]: db =>
      val events: Coll = db.collection(mongo.swiss.name)
      val pairings: Coll = db.collection(mongo.pairing.name)
      val players: Coll = db.collection(mongo.player.name)
      val ongoing = $doc("s" -> s.id, "t" -> true)
      pairings
        .updateField($id(id) ++ ongoing ++ $doc("r" -> s.round), "t", status)
        .flatMap: updated =>
          if updated.n == 0 then fuccess(none[Int])
          else
            for
              locked <- events.incField(active(s) ++ $doc("settings.n" -> s.round.value), "nbOngoing", -1)
              _ = require(locked.n == 1, s"Swiss ${s.id} changed during final result")
              _ <- absent.so: user =>
                players
                  .updateField($id(SwissPlayer.makeId(s.id, user)), SwissPlayer.Fields.absent, true)
                  .void
              // Use aggregation inside the transaction to avoid loading a row for each live pairing.
              live <- pairings.aggregateOne(): framework =>
                import framework.*
                Match(ongoing) -> List(Count("n"))
              count = live.fold(0)(_.getAsOpt[Int]("n").get)
              update = if count == 0 then pending(s) else $set("nbOngoing" -> count)
              saved <- events.update.one(active(s), update)
              _ = require(saved.n == 1, s"Swiss ${s.id} changed while recording final result")
            yield count.some

  // Only an explicit organizer cancellation may stop an ongoing pairing.
  def schedule(s: Swiss, cancel: Boolean): Fu[Boolean] =
    val ongoing = $doc("s" -> s.id, "t" -> true)
    if cancel then
      transaction: db =>
        val events: Coll = db.collection(mongo.swiss.name)
        val pairings: Coll = db.collection(mongo.pairing.name)
        for
          ticket <- events.update.one(active(s), pending(s))
          _ <- (ticket.n == 1).so(pairings.delete.one(ongoing).void)
        yield ticket.n == 1
    else
      mongo.pairing
        .countSel(ongoing)
        .flatMap: playing =>
          if playing > 0 then
            // Repair a stale counter without discarding live games.
            mongo.swiss.update
              .one(active(s), $unset("nextRoundAt") ++ $set("nbOngoing" -> playing))
              .inject(false)
          else mongo.swiss.update.one(active(s), pending(s)).map(_.n == 1)

  def commit(s: Swiss, order: List[SwissPlayer]): Fu[Boolean] =
    require(s.isFinishing)
    require(
      order.size == s.nbPlayers && order.map(_.id).distinct.size == order.size,
      s"Invalid Swiss roster ${s.id}"
    )
    transaction: db =>
      val events: Coll = db.collection(mongo.swiss.name)
      val players: Coll = db.collection(mongo.player.name)
      for
        won <- events.update.one(
          active(s) ++ $doc("nbPlayers" -> order.size, "settings.n" -> s.round.value),
          $unset("nextRoundAt", "lastRoundAt", "featurable") ++ $set(
            "finishedAt" -> nowInstant,
            "winnerId" -> order.headOption.map(p => if p.userId.isGhost then UserId.ghost else p.userId)
          )
        )
        _ <- (won.n == 1).so:
          val update = players.update(ordered = true)
          for
            ranks <- order.zipWithIndex.parallel:
              case (player, index) =>
                update.element(
                  q = $id(player.id) ++ $doc("s" -> s.id),
                  u = SwissScoring.scoreUpdate(player, Some(index + 1))
                )
            _ <- ranks.nonEmpty.so:
              update
                .many(ranks)
                .map: written =>
                  require(written.n == ranks.size, s"Missing Swiss player while finishing ${s.id}")
          yield ()
      yield won.n == 1

  // Re-keying a player changes its immutable _id. Read the current row in the same
  // transaction as its replacement so a competing finish must win or retry in full.
  def anonymize(id: SwissId, user: UserId, anonymous: => UserId): Funit =
    transaction: db =>
      val events: Coll = db.collection(mongo.swiss.name)
      val players: Coll = db.collection(mongo.player.name)
      val pairings: Coll = db.collection(mongo.pairing.name)
      val original = SwissPlayer.makeId(id, user)
      for
        row <- players.byId[Bdoc](original)
        ghost = anonymous
        _ <- row.so: player =>
          require(player.getAsOpt[SwissId]("s").contains(id) && player.getAsOpt[UserId]("u").contains(user))
          val retained =
            $doc(player.elements.filterNot(e => e.name == "_id" || e.name == "u").map(e => e.name -> e.value))
          val replacement = $doc("_id" -> SwissPlayer.makeId(id, ghost), "u" -> ghost) ++ retained
          for
            removed <- players.delete.one($id(original))
            _ = require(removed.n == 1, s"Missing Swiss player during erasure in $id")
            _ <- players.insert.one(replacement)
          yield ()
        winner <- events.updateField($id(id) ++ $doc("winnerId" -> user), "winnerId", UserId.ghost)
        games <- pairings.update.one($doc("s" -> id, "p" -> user), $set("p.$" -> ghost), multi = true)
        // Replays have no remaining references. Never fabricate a missing participant.
        _ = require(row.isDefined || (winner.n == 0 && games.n == 0), s"Orphan Swiss participant in $id")
      yield ()
