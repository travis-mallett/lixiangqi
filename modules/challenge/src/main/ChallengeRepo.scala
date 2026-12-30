package lila.challenge

import lila.db.Transaction
import lila.db.dsl.{ *, given }

final private class ChallengeRepo(coll: Coll)(using
    ec: Executor
):

  import BSONHandlers.given
  import Challenge.*

  import lila.core.game.maxPlayingRealtime

  def byId(id: ChallengeId) = coll.find($id(id)).one[Challenge]

  def byIdFor(id: ChallengeId, dest: User) =
    coll.find($id(id) ++ $doc("destUser.id" -> dest.id)).one[Challenge]

  def exists(id: ChallengeId) = coll.countSel($id(id)).dmap(0 <)

  def insert(c: Challenge): Funit =
    coll.insert.one(c) >> c.challengerUser.so: challenger =>
      createdByChallengerId()(challenger.id).flatMap:
        case challenges if challenges.sizeIs <= maxPlayingRealtime.value => funit
        case challenges => challenges.drop(maxPlayingRealtime.value).map(_.id).sequentiallyVoid(remove)

  private def createdList(selector: Bdoc, max: Int): Fu[List[Challenge]] =
    coll.find(selectCreated ++ selector).sort($sort.asc("createdAt")).cursor[Challenge]().list(max)

  def createdByChallengerId(max: Int = 50)(userId: UserId): Fu[List[Challenge]] =
    createdList($doc("challenger.id" -> userId), max)

  def createdByDestId(max: Int = 50)(userId: UserId): Fu[List[Challenge]] =
    createdList($doc("destUser.id" -> userId), max)

  def createdByPopularDestId(max: Int = 50)(userId: UserId): Fu[List[Challenge]] = for
    realTime <- createdList($doc("destUser.id" -> userId, "timeControl.l".$exists(true)), max)
    corres <- (realTime.sizeIs < max).so(
      createdList(
        $doc($doc("destUser.id" -> userId), "timeControl.l".$exists(false)),
        max - realTime.size
      )
    )
  yield realTime ::: corres

  private def joinable(id: ChallengeId, status: Bdoc = selectCreatedOrOffline) =
    $id(id) ++ status ++ $doc("expiresAt".$gt(nowInstant))

  // Both clients can have read an empty challenger before entering the acceptance queue.
  def claim(c: Challenge, color: Option[Color]): Fu[Boolean] =
    if c.challengerIsOpen then fuFalse
    else
      coll.update
        .one(
          joinable(c.id) ++ $doc("challenger" -> $empty),
          $set($doc("challenger" -> c.challenger) ++ color.so { seat =>
            $doc("colorChoice" -> Challenge.ColorChoice(seat), "finalColor" -> seat)
          })
        )
        .map(_.n == 1)

  private def current(c: Challenge, status: Bdoc = selectCreatedOrOffline) =
    val destination = c.destUserId.fold($doc("destUser.id".$exists(false)))(id => $doc("destUser.id" -> id))
    joinable(c.id, status) ++ $doc("challenger" -> c.challenger) ++ destination

  def retarget(c: Challenge, dest: Challenger.Registered): Fu[Boolean] =
    coll.update.one(current(c), $set("destUser" -> dest)).map(_.nModified == 1)

  // The conditional write and game must become visible together. A failed insert rolls back the
  // transition with no compensating write that could overwrite a later cancellation or new owner.
  def accept(c: Challenge, game: Game, games: lila.game.GameRepo)(using Scheduler): Fu[Boolean] =
    val owner = game.player(c.finalColor).userId
    val opponent = game.player(!c.finalColor).userId
    if c.challengerIsOpen || game.id != c.gameId || owner != c.challengerUserId ||
      !c.destUserId.forall(opponent.contains) || owner.exists(opponent.contains)
    then fuFalse
    else
      Transaction(coll.db, 10.seconds): db =>
        val challenges: Coll = db.collection(coll.name)
        challenges.update
          .one(current(c), statusUpdate(Status.Accepted))
          .flatMap: updated =>
            if updated.n != 1 then fuFalse
            else games.insertInTransaction(db, game).inject(true)
      .recoverWith:
        case error: Transaction.CommitUnknown =>
          ChallengeRepo.resolveCommit(error, game)(games.game(game.id))

  private[challenge] def allWithUserId(userId: UserId): Fu[List[Challenge]] =
    (createdByChallengerId()(userId), createdByDestId()(userId)).mapN(_ ::: _)

  private def sameOrigAndDest(c: Challenge): Fu[Option[Challenge]] =
    ~(for
      challengerSelect <- c.challenger match
        case Challenger.Registered(uid, _) => some("challenger.id" -> uid.value)
        case Challenger.Anonymous(sid) => some("challenger.s" -> sid)
        case _ => none
      destUserId <- c.destUserId
      if c.active
    yield coll.one[Challenge](
      selectCreated ++ $doc(
        challengerSelect,
        "destUser.id" -> destUserId
      )
    ))

  private[challenge] def insertIfMissing(c: Challenge) = sameOrigAndDest(c).flatMap:
    case Some(prev) if prev.rematchOf.exists(c.rematchOf.has) => funit
    case Some(prev) if prev.id == c.id => funit
    case Some(prev) => cancel(prev) >> insert(c)
    case None => insert(c)

  private[challenge] def countCreatedByDestId(userId: UserId): Fu[Int] =
    coll.countSel(selectCreated ++ $doc("destUser.id" -> userId))

  private[challenge] def realTimeUnseenSince(date: Instant, max: Int): Fu[List[Challenge]] =
    coll
      .find(
        $doc(
          "seenAt".$lt(date),
          "status" -> Status.Created.id,
          "timeControl.l".$exists(true)
        )
      )
      .cursor[Challenge]()
      .list(max)

  private[challenge] def expired(max: Int): Fu[List[Challenge]] =
    coll.list[Challenge]("expiresAt".$lt(nowInstant), max)

  def setSeenAgain(id: ChallengeId) =
    coll.update
      .one(
        $id(id) ++ $doc("status" -> Status.Offline, "expiresAt".$gt(nowInstant)),
        $set("status" -> Status.Created, "seenAt" -> nowInstant, "expiresAt" -> inTwoWeeks)
      )
      .map(_.n == 1)

  def setSeen(id: ChallengeId) =
    coll.updateField($id(id) ++ selectCreated, "seenAt", nowInstant).void

  def offline(c: Challenge) =
    coll.update
      .one(current(c, selectCreated) ++ $doc("seenAt" -> c.seenAt), statusUpdate(Status.Offline))
      .map(_.n == 1)

  def cancel(c: Challenge) =
    coll.update.one(current(c), statusUpdate(Status.Canceled)).map(_.n == 1)

  def decline(c: Challenge, reason: Challenge.DeclineReason) =
    val fields = (reason != Challenge.DeclineReason.default).so($doc("declineReason" -> reason))
    coll.update.one(current(c), statusUpdate(Status.Declined, fields)).map(_.n == 1)

  def statusById(id: ChallengeId) = coll.primitiveOne[Status]($id(id), "status")

  private def statusUpdate(status: Status, fields: Bdoc = $empty) =
    $set($doc("status" -> status, "expiresAt" -> nowInstant.plusHours(3)) ++ fields)

  def removeExpired(id: ChallengeId) =
    coll.delete.one($id(id) ++ $doc("expiresAt".$lt(nowInstant))).map(_.n == 1)

  private[challenge] def remove(id: ChallengeId) = coll.delete.one($id(id)).void

  private val selectCreated = $doc("status" -> Status.Created)
  private val selectCreatedOrOffline = $doc("status".$in(List(Status.Created, Status.Offline)))

private object ChallengeRepo:
  // An empty read cannot disprove an in-flight commit after a lost reply. Keep the reservation
  // until its normal expiry unless we can establish a different winning game.
  def resolveCommit(error: Transaction.CommitUnknown, game: Game)(
      probe: => Fu[Option[Game]]
  )(using Executor): Fu[Boolean] =
    probe
      .recoverWith { case probeError => fufail(new Transaction.CommitUnknown(probeError)) }
      .flatMap:
        case Some(saved) => fuccess(samePlayers(saved, game))
        case None => fufail(error)

  def samePlayers(saved: Game, expected: Game): Boolean =
    saved.id == expected.id && List(chess.White, chess.Black).forall: color =>
      val actual = saved.player(color)
      val wanted = expected.player(color)
      actual.id == wanted.id && actual.userId == wanted.userId
