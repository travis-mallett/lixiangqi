package lila.threeKingdoms

import lila.db.dsl.{ *, given }
import reactivemongo.api.bson.Macros.Annotations.Key
import reactivemongo.pekkostream.cursorProducer
import reactivemongo.api.indexes.{ Index, IndexType }

final class GameRepo(val coll: Coll)(using Executor):
  import BSONHandlers.given
  private val localReceipt = "localReceipt"
  // Share an in-flight index build, but allow the next request to retry a failed build.
  private var receiptIndexBuild: Option[Funit] = None
  private def receiptIndex: Funit = synchronized:
    receiptIndexBuild
      .filterNot(_.value.exists(_.isFailure))
      .getOrElse:
        val build = coll.indexesManager
          .ensure(
            Index(Seq(localReceipt -> IndexType.Ascending), unique = true, sparse = true)
          )
          .void
        receiptIndexBuild = Some(build)
        build

  private val publicGame = $doc("source" -> $doc("$ne" -> LocalCompletion.source))

  private[threeKingdoms] def insertLocal(game: KingdomGame, receipt: Option[String]): Funit =
    require(game.source == LocalCompletion.source && game.position.finished && game.userIds.isEmpty)
    receiptIndex.flatMap: _ =>
      val doc = summon[reactivemongo.api.bson.BSONDocumentWriter[KingdomGame]].writeTry(game).get
      coll.insert.one(doc ++ receipt.fold($empty)(key => $doc(localReceipt -> key))).void

  private[threeKingdoms] def localByReceipt(receipt: String): Fu[Option[KingdomGame]] =
    coll.one[KingdomGame]($doc(localReceipt -> receipt, "source" -> LocalCompletion.source))

  // Distinguish unreadable game data from a failed read or an available ID.
  private[threeKingdoms] def existingForStart(id: GameId): Fu[Option[scala.util.Try[KingdomGame]]] =
    coll
      .byId[Bdoc](id)
      .map(_.map: row =>
        scala.util.Try(summon[reactivemongo.api.bson.BSONDocumentReader[KingdomGame]].readDocument(row).get))

  def byId(id: GameId): Fu[Option[KingdomGame]] = coll.byId[KingdomGame](id)
  def byIds(ids: Seq[GameId]): Fu[List[KingdomGame]] =
    if ids.isEmpty then fuccess(Nil) else coll.byOrderedIds[KingdomGame, GameId](ids)(_.id)

  def previews(ids: List[GameId]): Fu[List[GamePreview]] =
    coll.byOrderedIds[GamePreview, GameId](ids, Some($doc("position" -> true, "seats" -> true)))(_.id)

  def historySelector(user: UserId, filter: String, opponent: Option[UserId] = None): Bdoc =
    $doc("users" -> user, "aborted" -> $doc("$ne" -> true)) ++ (filter match
      case "win" => $doc("winners" -> user)
      case "loss" => $doc("losers" -> user)
      case "draw" => $doc("draws" -> user)
      case "playing" => $doc("playingUsers" -> user)
      case "me" => $doc("users" -> $doc("$all" -> (user :: opponent.toList).distinct))
      case _ => $empty)
  def insert(game: KingdomGame): Funit = coll.insert.one(game).void
  def save(previous: KingdomGame, next: KingdomGame): Fu[Boolean] =
    val fields = summon[reactivemongo.api.bson.BSONDocumentWriter[KingdomGame]].writeTry(next).get -- "_id"
    // Preserve independently owned delivery receipts when game state advances.
    val update = $doc("$set" -> fields) ++
      (if next.deadline.isEmpty then $doc("$unset" -> $doc("deadline" -> true)) else $empty)
    coll.update.one($id(previous.id) ++ $doc("revision" -> previous.revision), update).map(_.n == 1)
  def history(
      user: Option[UserId],
      before: Option[(Instant, GameId)],
      limit: Int = 20
  ): Fu[List[KingdomGame]] =
    coll
      .find(
        user.fold(publicGame)(id => $doc("users" -> id)) ++
          before.fold($empty) { (at, id) =>
            $doc(
              "$or" -> $arr(
                $doc("createdAt" -> $doc("$lt" -> at)),
                $doc("createdAt" -> at, "_id" -> $doc("$lt" -> id))
              )
            )
          }
      )
      .sort($doc("createdAt" -> -1, "_id" -> -1))
      .cursor[KingdomGame](ReadPref.sec)
      .list(limit.max(1).min(100))
  def countPlaying(user: UserId): Fu[Int] = coll.countSel($doc("playingUsers" -> user))

  private val realtimeClocks =
    List[Bdoc]("clock.config.initialSeconds".$gt(0), "clock.config.incrementSeconds".$gt(0))

  def countInPlay(playerBoards: Set[(GameId, UserId)]): Fu[Int] =
    val attended = playerBoards
      .groupMap(_._1)(_._2)
      .iterator
      .map: (id, users) =>
        $id(id) ++ $doc("playingUsers".$in(users))
    coll.countSel($doc("finished" -> false) ++ $or((realtimeClocks ++ attended)*))

  def playingLive(user: UserId): Fu[Boolean] =
    coll.exists($doc("playingUsers" -> user) ++ $or(realtimeClocks*))
  private def activeCursor(user: UserId) =
    coll.find($doc("playingUsers" -> user)).sort($sort.desc("createdAt")).cursor[KingdomGame]()

  def activeFor(user: UserId): Fu[List[KingdomGame]] = activeCursor(user).list(20)
  def allActiveFor(user: UserId): Fu[List[KingdomGame]] = activeCursor(user).listAll()
  def activeCorrespondenceBetween(user: UserId, opponent: UserId): Fu[Option[KingdomGame]] =
    coll
      .find(
        $doc("playingUsers".$all(List(user, opponent))) ++ $nor(realtimeClocks*)
      )
      .sort($sort.desc("createdAt"))
      .one[KingdomGame]

  def countWith(a: UserId, b: UserId): Fu[Int] =
    coll.countSel($doc("users" -> $doc("$all" -> List(a, b).distinct)))

  def recentActivity(user: UserId): Fu[List[(Instant, lila.core.rating.Score)]] =
    coll
      .aggregateList(7, _.sec): framework =>
        import framework.*
        def result(field: String) = Sum($doc("$cond" -> $arr($doc("$in" -> $arr(user, s"$$$field")), 1, 0)))
        Match($doc("users" -> user, "finished" -> true, "aborted" -> $doc("$ne" -> true))) -> List(
          Group($doc("$dateTrunc" -> $doc("date" -> "$movedAt", "unit" -> "day")))(
            "win" -> result("winners"),
            "loss" -> result("losers"),
            "draw" -> result("draws")
          ),
          Sort(Descending("_id")),
          Limit(7)
        )
      .map(
        _.flatMap(d =>
          d.getAsOpt[Instant]("_id")
            .map(at =>
              at -> lila.core.rating.Score(
                d.int("win").getOrElse(0),
                d.int("loss").getOrElse(0),
                d.int("draw").getOrElse(0),
                None
              )
            )
        )
      )

  def exportUser(user: UserId, from: Option[Instant] = None, until: Option[Instant] = None)(using
      org.apache.pekko.stream.Materializer
  ): org.apache.pekko.stream.scaladsl.Source[KingdomGame, ?] =
    coll
      .find($doc("users" -> user) ++ (if from.nonEmpty || until.nonEmpty then
                                        $doc(
                                          "createdAt" -> (from.fold($empty)(at => $doc("$gte" -> at)) ++ until
                                            .fold($empty)(at => $doc("$lt" -> at)))
                                        )
                                      else $empty))
      .sort($sort.asc("createdAt"))
      .cursor[KingdomGame](ReadPref.sec)
      .documentSource()
  def playing(user: UserId): Fu[List[KingdomGame]] =
    coll
      .find($doc("users" -> user, "finished" -> false))
      .sort($sort.desc("createdAt"))
      .cursor[KingdomGame]()
      .list(20)
  def live: Fu[List[KingdomGame]] =
    coll
      .find($doc("finished" -> false))
      .sort($sort.desc("movedAt"))
      .cursor[KingdomGame](ReadPref.sec)
      .list(20)
  def recentFinished: Fu[List[GamePreview]] =
    coll
      .find(
        publicGame ++ $doc("finished" -> true, "aborted" -> $doc("$ne" -> true)),
        Some($doc("position" -> true, "seats" -> true))
      )
      .sort($sort.desc("movedAt"))
      .cursor[GamePreview](ReadPref.sec)
      .list(8)
  def recentFinishedMinPlies(minPlies: Int): Fu[Option[KingdomGame]] =
    coll
      .find(
        publicGame ++ $doc(
          "finished" -> true,
          "aborted" -> $doc("$ne" -> true),
          s"events.${(minPlies - 1).max(0)}" -> $doc("$exists" -> true)
        )
      )
      .sort($sort.desc("movedAt"))
      .cursor[KingdomGame](ReadPref.sec)
      .headOption

  def expired(now: Long): Fu[List[KingdomGame]] =
    coll
      .find($doc("finished" -> false, "deadline" -> $doc("$lte" -> now)))
      .sort($sort.asc("deadline"))
      .cursor[KingdomGame]()
      .list(100)
  def unattendedDuels: Fu[List[KingdomGame]] =
    coll.find($doc("unattendedDuel" -> true)).sort($sort.asc("movedAt")).cursor[KingdomGame]().list(4)
  def unsettled: Fu[List[KingdomGame]] =
    coll
      .find($doc("finished" -> true, "settled" -> false))
      .sort($sort.asc("movedAt"))
      .cursor[KingdomGame]()
      .list(50)
  def tournamentGames(
      id: TourId,
      user: Option[UserId] = None,
      playingOnly: Boolean = false,
      limit: Int = 20
  ): Fu[List[KingdomGame]] =
    coll
      .find(
        $doc("tournamentId" -> id) ++ user.fold($empty)(u => $doc("users" -> u)) ++
          (if playingOnly then $doc("finished" -> false) else $empty)
      )
      .sort($sort.desc("createdAt"))
      .cursor[KingdomGame]()
      .list(limit)

  def tournamentCount(id: TourId): Fu[Int] = coll.countSel($doc("tournamentId" -> id))
  def tournamentExport(id: TourId, user: Option[UserId])(using
      org.apache.pekko.stream.Materializer
  ): org.apache.pekko.stream.scaladsl.Source[KingdomGame, ?] =
    coll
      .find($doc("tournamentId" -> id) ++ user.fold($empty)(u => $doc("users" -> u)))
      .sort($sort.asc("createdAt"))
      .cursor[KingdomGame](ReadPref.sec)
      .documentSource()
  def unrecordedTournament(id: TourId): Fu[List[KingdomGame]] =
    coll
      .find($doc("tournamentId" -> id, "finished" -> true, "tournamentRecorded" -> $doc("$ne" -> true)))
      .cursor[KingdomGame]()
      .list(100)
  def recordTournamentResult(id: GameId): Funit =
    coll.update.one($id(id), $set("tournamentRecorded" -> true)).void
  def voidTournamentMatches(id: TourId, user: UserId): Funit =
    coll.update
      .one($doc("tournamentId" -> id, "users" -> user), $set("tournamentVoid" -> true), multi = true)
      .void

  // Score sheets and pairing history never read the potentially large action log.
  def tournamentResults(
      id: TourId,
      user: Option[UserId] = None,
      until: Option[Instant] = None,
      recent: Option[Int] = None,
      playingOnly: Boolean = false
  ): Fu[List[TournamentResult]] =
    coll
      .find(
        $doc("tournamentId" -> id) ++ user.fold($empty)(u => $doc("users" -> u)) ++
          until.fold($empty)(at =>
            $doc("finished" -> true, "tournamentVoid" -> $doc("$ne" -> true), "movedAt" -> $doc("$lte" -> at))
          ) ++
          (if playingOnly then $doc("finished" -> false) else $empty),
        Some($doc("users" -> true, "position" -> true, "createdAt" -> true, "movedAt" -> true))
      )
      .sort($sort.desc("createdAt"))
      .cursor[Bdoc]()
      .list(recent.getOrElse(Int.MaxValue))
      .map:
        _.reverse.map: d =>
          TournamentResult(
            d.getAsOpt[GameId]("_id").get,
            d.getAsOpt[Vector[UserId]]("users").get,
            d.getAsOpt[Position]("position").get,
            d.getAsOpt[Instant]("createdAt").get,
            d.getAsOpt[Instant]("movedAt").get
          )

final case class GamePreview(@Key("_id") id: GameId, position: Position, seats: Vector[Seat])

final case class TournamentResult(
    id: GameId,
    users: Vector[UserId],
    position: Position,
    createdAt: Instant,
    movedAt: Instant
):
  def points(user: UserId): Option[Int] =
    Option
      .when(position.finished)(users.indexOf(user))
      .filter(_ >= 0)
      .flatMap(i => position.placement(Kingdom.values(i)))
      .map(place => ((3d - place) * 2).toInt)
