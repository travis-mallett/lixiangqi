package lila.game

import chess.format.Fen
import chess.{ ByColor, Color, Status }
import lila.core.rank.RankChange
import lila.core.rank.RankDiff.*
import reactivemongo.pekkostream.{ PekkoStreamCursor, cursorProducer }
import reactivemongo.api.bson.*
import reactivemongo.api.commands.WriteResult
import reactivemongo.api.{ Cursor, WriteConcern }
import scalalib.ThreadLocalRandom

import lila.core.game.*
import lila.db.dsl.{ *, given }
import lila.db.isDuplicateKey
import lila.game.GameExt.*

final class GameRepo(c: Coll)(using Executor) extends lila.core.game.GameRepo(c):

  export BSONHandlers.{ statusHandler, gameHandler }
  import BSONHandlers.given
  import lila.game.Game.BSONFields as F
  import lila.game.Player.{ BSONFields as PF, HoldAlert, given }

  def activeCorrespondenceBetween(
      user: UserId,
      opponent: UserId,
      variant: lila.xiangqi.GameVariant
  ): Fu[List[Game]] =
    coll
      .find(Query.nowPlayingVs(user, opponent) ++ Query.clocklessInPlay ++ Query.nativeVariant(variant))
      .sort(Query.sortAntiChronological)
      .cursor[Game]()
      .listAll()

  def activeCorrespondenceOpponents(
      user: UserId,
      variant: lila.xiangqi.GameVariant
  ): Fu[Set[UserId]] =
    coll
      .distinctEasy[UserId, List](
        F.playingUids,
        Query.nowPlaying(user) ++ Query.clocklessInPlay ++ Query.nativeVariant(variant)
      )
      .map(_.toSet - user)

  def game(gameId: GameId): Fu[Option[Game]] = coll.byId[Game](gameId)

  /** One public diagram per game. Do not load move histories, player secrets, or concealed deals just to
    * render a page of miniatures.
    */
  def previews(ids: List[GameId]): Fu[List[GameRepo.Preview]] = ids.nonEmpty.so:
    val projection = lila.game.LightGame.projection ++ $doc(
      "fen" -> $doc("$arrayElemAt" -> $arr(s"$$${F.xiangqi}.states.fen", -1)),
      "imported" -> $doc("$ne" -> $arr($doc("$type" -> s"$$${F.pgnImport}"), "missing"))
    )
    coll
      .find($inIds(ids), projection.some)
      .cursor[Bdoc]()
      .list(ids.size)
      .map: docs =>
        docs.flatMap: doc =>
          def name(field: String) = doc.getAsOpt[Bdoc](field).flatMap(_.string(PF.name))
          for
            game <- doc.asOpt[LightGame]
            fen <- doc.string("fen")
          yield GameRepo.Preview(
            game,
            fen,
            ByColor(name(F.whitePlayer), name(F.blackPlayer)),
            game.playable && !doc.booleanLike("imported").contains(true)
          )

  def markVariantStats(game: Game): Funit =
    if lila.xiangqi.VariantPolicy.isCatalogue(game.nativeVariant) then
      coll.update.one($id(game.id), $set("variantStats" -> 1)).void
    else funit

  private val catalogueDuelRulesets =
    lila.xiangqi.VariantPolicy.catalogue.filter(_.playerCount == 2).map(_.defaultRuleset.key)

  def pendingVariantStats: Fu[List[Game]] =
    coll
      .find(
        Query.finished ++ $doc(
          s"${F.xiangqi}.ruleset".$in(catalogueDuelRulesets),
          "variantStats" -> $doc("$ne" -> 1)
        )
      )
      .sort($sort.asc(F.completedAt))
      .cursor[Game]()
      .list(100)
  def gameFromSecondary(gameId: GameId): Fu[Option[Game]] = coll.secondary.byId[Game](gameId)

  def gamesFromSecondary(gameIds: Seq[GameId]): Fu[List[Game]] = gameIds.nonEmpty.so:
    coll.byOrderedIds[Game, GameId](gameIds, readPref = _.sec)(_.id)

  def gameOptionsFromSecondary(gameIds: Seq[GameId]): Fu[List[Option[Game]]] = gameIds.nonEmpty.so:
    coll.optionsByOrderedIds[Game, GameId](gameIds, none, _.sec)(_.id)

  val light: lila.core.game.GameLightRepo = new:

    import lila.game.LightGame.projection

    def gamesFromPrimary(gameIds: Seq[GameId]): Fu[List[LightGame]] =
      coll.byOrderedIds[LightGame, GameId](gameIds, projection = projection.some)(_.id)

    def gamesFromSecondary(gameIds: Seq[GameId]): Fu[List[LightGame]] =
      coll.byOrderedIds[LightGame, GameId](gameIds, projection = projection.some, _.sec)(_.id)

  def finished(gameId: GameId): Fu[Option[Game]] =
    coll.one[Game]($id(gameId) ++ Query.finished)

  def player(gameId: GameId, color: Color): Fu[Option[Player]] =
    game(gameId).dmap2 { _.player(color) }

  def player(gameId: GameId, playerId: GamePlayerId): Fu[Option[Player]] =
    game(gameId).dmap: gameOption =>
      gameOption.flatMap(_.playerById(playerId))

  def player(playerRef: PlayerRef): Fu[Option[Player]] =
    player(playerRef.gameId, playerRef.playerId)

  def pov(gameId: GameId, color: Color): Fu[Option[Pov]] =
    game(gameId).dmap2 { Pov(_, color) }

  def pov(playerRef: PlayerRef): Fu[Option[Pov]] =
    game(playerRef.gameId).dmap { _.flatMap { _.playerIdPov(playerRef.playerId) } }

  def pov(fullId: GameFullId): Fu[Option[Pov]] = pov(PlayerRef(fullId))

  def pov(ref: PovRef): Fu[Option[Pov]] = pov(ref.gameId, ref.color)

  def remove(id: GameId): Funit = coll.delete.one($id(id)).void

  def userPovsByGameIds[U: UserIdOf](
      gameIds: List[GameId],
      user: U,
      readPref: ReadPref = _.sec
  ): Fu[List[Pov]] =
    coll
      .byOrderedIds[Game, GameId](gameIds, readPref = readPref)(_.id)
      .dmap:
        _.flatMap(Pov(_, user))

  def recentPovsByUserFromSecondary[U: UserIdOf](user: U, nb: Int, select: Bdoc = $empty): Fu[List[Pov]] =
    recentGamesFromSecondaryCursor(Query.user(user) ++ select)
      .list(nb)
      .map { _.flatMap(Pov(_, user)) }

  def recentGamesFromSecondaryCursor(select: Bdoc = $empty) =
    coll
      .find(select)
      .sort(Query.sortCreated)
      .cursor[Game](ReadPref.sec)

  def recentFinishedGamesFromSecondary(user: User, max: Max) =
    coll
      .find(Query.user(user.id) ++ Query.finished)
      .sort(Query.sortCreated)
      .cursor[Game](ReadPref.sec)
      .list(max.value)

  // both players must be in the userId set
  def ongoingByUserIdsCursor(userIds: Set[UserId]): PekkoStreamCursor[Game] =
    coll
      .aggregateWith[Game](readPreference = ReadPref.sec): framework =>
        import framework.*
        List(
          Match($doc(lila.game.Game.BSONFields.playingUids -> $doc("$in" -> userIds, "$size" -> 2))),
          AddFields:
            $doc:
              "both" -> $doc("$setIsSubset" -> $arr("$" + F.playingUids, userIds))
          ,
          Match($doc("both" -> true))
        )

  // only one player needs to be in the userId set
  def ongoingByOneOfUserIdsCursor(userIds: Iterable[UserId]): PekkoStreamCursor[Game] =
    coll
      .find($doc(F.playingUids.$in(userIds)))
      .cursor[Game](ReadPref.sec)

  def finishedByOneOfUserIdsSince(userIds: Iterable[UserId], since: Instant): PekkoStreamCursor[Game] =
    coll
      .find:
        Query.finished ++
          Query.users(userIds) ++
          Query.createdSince(since.minusHours(3)) ++
          $doc(F.movedAt.$gt(since))
      .hint(coll.hint("us_1_ca_-1")) // important index hit. Do not sort the query.
      .cursor[Game](ReadPref.sec)

  def gamesForAssessment(userId: UserId, nb: Int): Fu[List[Game]] =
    coll
      .find(
        Query.finished
          ++ Query.ranked
          ++ Query.user(userId)
          ++ Query.analysed(true)
          ++ Query.turnsGt(20)
          ++ Query.clockHistory(true)
      )
      .sort($sort.asc(F.createdAt))
      .cursor[Game](ReadPref.sec)
      .list(nb)

  def extraGamesForIrwin(userId: UserId, nb: Int): Fu[List[Game]] =
    coll
      .find(
        Query.finished
          ++ Query.ranked
          ++ Query.user(userId)
          ++ Query.turnsGt(22)
          ++ Query.variantStandard
          ++ Query.clock(true)
      )
      .sort($sort.asc(F.createdAt))
      .cursor[Game](ReadPref.sec)
      .list(nb)

  def unanalysedGames(gameIds: Seq[GameId], max: Max = Max(100)): Fu[List[Game]] =
    coll
      .find($inIds(gameIds) ++ Query.analysed(false) ++ Query.turns(30 -> 160))
      .cursor[Game](ReadPref.sec)
      .list(max.value)

  def cursor(
      selector: Bdoc,
      readPref: ReadPref = _.sec
  ): PekkoStreamCursor[Game] =
    coll.find(selector).cursor[Game](readPref)

  def docCursor(
      selector: Bdoc,
      project: Option[Bdoc] = none
  ): PekkoStreamCursor[Bdoc] =
    coll.find(selector, project).cursor[Bdoc](ReadPref.sec)

  def sortedCursor(
      selector: Bdoc,
      sort: Bdoc,
      batchSize: Int = 0,
      hint: Option[Bdoc] = none
  ): PekkoStreamCursor[Game] =
    val query = coll.find(selector).sort(sort).batchSize(batchSize)
    hint.map(coll.hint).foldLeft(query)(_.hint(_)).cursor[Game](ReadPref.sec)

  def sortedCursor(user: UserId, pk: PerfKey): PekkoStreamCursor[Game] =
    sortedCursor(
      Query.user(user.id) ++
        Query.finished ++
        Query.turnsGt(2) ++
        Query.variant(lila.rating.PerfType.variantOf(pk)),
      Query.sortChronological
    )

  def byIdsCursor(ids: Iterable[GameId]): Cursor[Game] = coll.find($inIds(ids)).cursor[Game]()

  def goBerserk(pov: Pov): Funit =
    val field = s"${pov.color.fold(F.whitePlayer, F.blackPlayer)}.${PF.berserk}"
    coll.updateField($id(pov.gameId), field, true).void

  def setBlindfold(pov: Pov, blindfold: Boolean): Funit =
    val field = s"${pov.color.fold(F.whitePlayer, F.blackPlayer)}.${PF.blindfold}"
    coll.update.one($id(pov.gameId), $setBoolOrUnset(field, blindfold)).void

  def update(progress: Progress): Funit =
    saveDiff(progress.origin.id, GameDiff(progress.origin, progress.game))

  private def saveDiff(gameId: GameId, diff: GameDiff.Diff): Funit =
    diff match
      case (Nil, Nil) => funit
      case (sets, unsets) =>
        coll.update
          .one(
            $id(gameId),
            nonEmptyMod("$set", $doc(sets)) ++ nonEmptyMod("$unset", $doc(unsets))
          )
          .void

  private def nonEmptyMod(mod: String, doc: Bdoc) =
    if doc.isEmpty then $empty else $doc(mod -> doc)

  def setRankChanges(id: GameId, changes: ByColor[RankChange]) =
    coll.update
      .one(
        $id(id),
        $set(
          s"${F.whitePlayer}.${PF.rank}.d" -> changes.white.diff.value,
          s"${F.whitePlayer}.${PF.rank}.a" -> changes.white.rank.value,
          s"${F.blackPlayer}.${PF.rank}.d" -> changes.black.diff.value,
          s"${F.blackPlayer}.${PF.rank}.a" -> changes.black.rank.value
        )
      )
      .void

  // Use Env.round.proxy.urgentGames to get in-heap states!
  def urgentPovsUnsorted[U: UserIdOf](user: U): Fu[List[Pov]] =
    coll
      .list[Game](Query.nowPlaying(user.id), maxPlaying.value + 5)
      .dmap:
        _.flatMap { Pov(_, user) }

  def countWhereUserTurn(userId: UserId): Fu[Int] =
    val setup = s"${F.xiangqi}.janggiSetup"
    val turns = lila.xiangqi.Xiangqi.Side.values.toList.map: side =>
      val seat = if side.red then 0 else 1
      $doc(
        s"${F.playerUids}.$seat" -> userId,
        "$or" -> List(
          $doc(setup -> side.key),
          $doc(setup -> BSONNull, F.turns -> $doc("$mod" -> $arr(2, seat)))
        )
      )
    // Use the active-player index, then check the color-preserving seat array.
    coll.countSel(Query.nowPlaying(userId) ++ $doc("$or" -> turns))

  def playingRealtimeNoAi(user: User): Fu[List[GameId]] =
    coll.distinctEasy[GameId, List](
      F.id,
      Query.nowPlaying(user.id) ++ Query.noAi ++ Query.clock(true),
      _.sec
    )

  def lastPlayedPlayingId(userId: UserId): Fu[Option[GameId]] =
    coll
      .find(Query.recentlyPlaying(userId), $id(true).some)
      .sort(Query.sortMovedAtNoIndex)
      .one[Bdoc](readPreference = ReadPref.pri)
      .dmap { _.flatMap(_.getAsOpt[GameId](F.id)) }

  def countPlaying(userId: UserId): Fu[Int] = coll.countSel(Query.nowPlaying(userId))

  def allPlaying[U: UserIdOf](user: U): Fu[List[Pov]] =
    coll
      .list[Game](Query.nowPlaying(user))
      .dmap { _.flatMap { Pov(_, user) } }

  def lastPlayed(userId: UserId): Fu[Option[Pov]] =
    coll
      .find(Query.user(userId))
      .sort($sort.desc(F.createdAt))
      .cursor[Game]()
      .list(2)
      .dmap { _.sortBy(_.movedAt).lastOption.flatMap(Pov(_, userId)) }

  def quickLastPlayedId(userId: UserId): Fu[Option[GameId]] =
    coll
      .find(Query.user(userId), $id(true).some)
      .sort($sort.desc(F.createdAt))
      .one[Bdoc]
      .dmap { _.flatMap(_.getAsOpt[GameId](F.id)) }

  def setTv(id: GameId) = coll.updateFieldUnchecked($id(id), F.tvAt, nowInstant)

  def setAnalysed(id: GameId, v: Boolean): Funit = coll.updateField($id(id), F.analysed, v).void

  def isAnalysed(game: Game): Fu[Boolean] = GameExt
    .analysable(game)
    .so:
      coll.exists($id(game.id) ++ Query.analysed(true))

  def analysed(id: GameId): Fu[Option[Game]] = coll.one[Game]($id(id) ++ Query.analysed(true))

  def exists(id: GameId) = coll.exists($id(id))

  def tournamentId(id: GameId): Fu[Option[String]] = coll.primitiveOne[String]($id(id), F.tournamentId)

  def incBookmarks(id: GameId, value: Int) =
    coll.update.one($id(id), $inc(F.bookmarks -> value)).void

  def setHoldAlert(pov: Pov, alert: HoldAlert): Funit =
    coll
      .updateField(
        $id(pov.gameId),
        holdAlertField(pov.color),
        alert
      )
      .void

  object holdAlert:
    private val holdAlertSelector = $or(
      holdAlertField(chess.White).$exists(true),
      holdAlertField(chess.Black).$exists(true)
    )
    private val holdAlertProjection = $doc(
      holdAlertField(chess.White) -> true,
      holdAlertField(chess.Black) -> true
    )
    private def holdAlertOf(doc: Bdoc, color: Color): Option[HoldAlert] =
      doc.child(color.fold("p0", "p1")).flatMap(_.getAsOpt[HoldAlert](PF.holdAlert))

    def game(game: Game): Fu[HoldAlert.Map] =
      coll
        .one[Bdoc](
          $doc(F.id -> game.id, holdAlertSelector),
          holdAlertProjection
        )
        .map:
          _.fold(HoldAlert.emptyMap) { doc =>
            chess.ByColor(holdAlertOf(doc, _))
          }

    def povs(povs: Seq[Pov]): Fu[Map[GameId, HoldAlert]] =
      coll
        .find(
          $doc($inIds(povs.map(_.gameId)), holdAlertSelector),
          holdAlertProjection.some
        )
        .cursor[Bdoc](ReadPref.sec)
        .listAll()
        .map { docs =>
          val idColors = povs.view.map { p =>
            p.gameId -> p.color
          }.toMap
          val holds = for
            doc <- docs
            id <- doc.getAsOpt[GameId]("_id")
            color <- idColors.get(id)
            holds <- holdAlertOf(doc, color)
          yield id -> holds
          holds.toMap
        }

  def hasHoldAlert(pov: Pov): Fu[Boolean] =
    coll.exists(
      $doc(
        $id(pov.gameId),
        holdAlertField(pov.color).$exists(true)
      )
    )

  private def holdAlertField(color: Color) = s"p${color.fold(0, 1)}.${PF.holdAlert}"

  private val finishUnsets = $doc(
    F.playingUids -> true,
    ("p0." + PF.isOfferingDraw) -> true,
    ("p1." + PF.isOfferingDraw) -> true,
    ("p0." + PF.proposeTakebackAt) -> true,
    ("p1." + PF.proposeTakebackAt) -> true
  )

  def finish(
      id: GameId,
      winnerColor: Option[Color],
      winnerId: Option[UserId],
      status: Status,
      abortBy: Option[Color] = None
  ): Funit =
    coll.update
      .one(
        $id(id) ++ F.completedAt.$exists(false),
        nonEmptyMod(
          "$set",
          $doc(
            F.winnerId -> winnerId,
            F.winnerColor -> winnerColor.map(_.white),
            F.status -> status,
            F.abortedBy -> abortBy
          )
        ) ++ $doc(
          "$currentDate" -> $doc(F.completedAt -> true),
          "$unset" -> finishUnsets.++ {
            // Titivate handles retention for aborted games.
            (status >= Status.Mate).so($doc(F.checkAt -> true))
          }
        )
      )
      .void

  def findRandomCheckmate(distribution: Int): Fu[Option[Game]] =
    coll
      .find(Query.mate ++ Query.variantStandard)
      .sort(Query.sortCreated)
      .skip(ThreadLocalRandom.nextInt(distribution))
      .one[Game]

  def insertDenormalized(g: Game, initialFen: Option[Fen.Full] = None): Funit =
    insertInto(coll, g, initialFen)

  def insertInTransaction(db: reactivemongo.api.DB, g: Game): Funit =
    insertInto(reactivemongo.api.TransactionCollection(db, coll), g, None)

  private def insertInto(target: Coll, g: Game, initialFen: Option[Fen.Full]): Funit =
    val g2 =
      if g.ranked && !lila.core.game.RankedGame.isAuthorized(g)
      then lila.core.game.RankedGame.asCasual(g)
      else g
    val userIds = g2.userIds.distinct
    val xiangqiInitialFen: Fen.Full = Fen.Full(g2.xiangqi.initialFen)
    val fen: Option[Fen.Full] = initialFen.orElse:
      g2.fromPosition.option(xiangqiInitialFen)
    val checkInHours =
      if g2.isPgnImport then none
      // Scheduled bulk clocks can remain intentionally paused for up to seven days.
      else if g2.moveTimePaused then some(24 * 10)
      else if g2.sourceIs(_.Api) then some(24 * 7)
      else if g2.hasClock then 1.some
      else some(24 * 10)
    val checkAt =
      if g2.isPgnImport then none
      else
        g2.moveTimeRemaining
          .flatMap(_ => g2.effectiveClockRemaining(g2.turnColor))
          .map(remaining => nowInstant.plusMillis((remaining + chess.Centis.ofSeconds(3)).millis))
          .orElse(g2.firstMoveDeadlineMillis.map(java.time.Instant.ofEpochMilli))
          .orElse(checkInHours.map(nowInstant.plusHours(_)))
    val bson = gameHandler.write(g2) ++ $doc(
      F.initialFen -> fen,
      F.checkAt -> checkAt,
      F.playingUids -> (g2.started && userIds.nonEmpty).option(userIds)
    )
    target.insert
      .one(bson)
      .addFailureEffect:
        case wr: WriteResult if isDuplicateKey(wr) => lila.mon.game.idCollision.increment()
      .void

  def removeRecentChallengesOf(userId: UserId) =
    coll.delete.one:
      Query.created ++ Query.friend ++ Query.user(userId) ++
        Query.createdSince(nowInstant.minusHours(1))

  // registered players who have played against userId recently in games from the Friend source
  def recentChallengersOf(userId: UserId, max: Max): Fu[List[UserId]] =
    coll
      .aggregateOne(_.sec): framework =>
        import framework.*
        Match(Query.user(userId)) -> List(
          Sort(Descending(F.createdAt)),
          Limit(1000),
          Match(Query.friend ++ Query.noAnon),
          Project($doc(F.playerUids -> true, F.id -> false)),
          UnwindField(F.playerUids),
          Match($doc(F.playerUids.$ne(userId))),
          PipelineOperator($doc("$sortByCount" -> s"$$${F.playerUids}")),
          Limit(max.value),
          Group(BSONNull)("users" -> PushField("_id"))
        )
      .map:
        _.so: obj =>
          ~obj.getAsOpt[List[UserId]]("users")

  def setCheckAt(g: Game, at: Instant) =
    coll.updateField($id(g.id), F.checkAt, at).void

  def unsetCheckAt(id: GameId): Funit =
    coll.unsetField($id(id), F.checkAt).void

  def unsetPlayingUids(g: Game): Unit =
    coll.update(ordered = false, WriteConcern.Unacknowledged).one($id(g.id), $unset(F.playingUids))

  def initialFen(game: Game): Fu[Option[Fen.Full]] =
    fuccess:
      Option
        .when(game.xiangqi.initialFen != lila.xiangqi.Xiangqi.startFen):
          Fen.Full(game.xiangqi.initialFen)

  def gameWithInitialFen(gameId: GameId): Fu[Option[WithInitialFen]] =
    game(gameId).flatMapz: game =>
      initialFen(game).dmap: fen =>
        WithInitialFen(game, fen).some

  def withInitialFen(game: Game): Fu[WithInitialFen] =
    initialFen(game).dmap { WithInitialFen(game, _) }

  def withInitialFens(games: List[Game]): Fu[List[(Game, Option[Fen.Full])]] =
    games.parallel: game =>
      initialFen(game).dmap { game -> _ }

  def count(query: Query.type => Bdoc): Fu[Int] = coll.countSel(query(Query))
  def countInPlay(playerBoards: Set[GameId]): Fu[Int] =
    val realtime = count(_.realtimeInPlay)
    // Separate the partial clock index scan from the primary-key lookup on attended boards.
    if playerBoards.isEmpty then realtime
    else realtime.zip(count(_.clocklessInPlay(playerBoards))).map(_ + _)

  def activeCorrespondenceGames(max: Int): Fu[List[Game]] =
    coll
      .find(Query.correspondenceInPlay)
      .sort(Query.sortCreated)
      .cursor[Game]()
      .list(max)

  def recentFinishedVariantGame(variant: lila.xiangqi.GameVariant, minPlies: Int): Fu[Option[Game]] =
    coll
      .find(Query.finishedMinPlies(minPlies) ++ Query.nativeVariant(variant))
      .sort(Query.sortCreated)
      .cursor[Game]()
      .list(5)
      .map(_.find(g => g.nativeVariant == variant && g.xiangqi.moves.size >= minPlies))

  def countSec(query: Query.type => Bdoc): Fu[Int] = coll.secondary.countSel(query(Query))

  private[game] def favoriteOpponents(
      userId: UserId,
      opponentLimit: Int,
      gameLimit: Int
  ): Fu[List[(UserId, Int)]] =
    coll
      .aggregateList(maxDocs = opponentLimit, _.sec): framework =>
        import framework.*
        Match($doc(F.playerUids -> userId)) -> List(
          Match($doc(F.playerUids -> $doc("$size" -> 2))),
          Sort(Descending(F.createdAt)),
          Limit(gameLimit), // only look in the last n games
          Project(
            $doc(
              F.playerUids -> true,
              F.id -> false
            )
          ),
          UnwindField(F.playerUids),
          Match($doc(F.playerUids.$ne(userId))),
          GroupField(F.playerUids)("gs" -> SumAll),
          Sort(Descending("gs")),
          Limit(opponentLimit)
        )
      .map(_.flatMap: obj =>
        obj.getAsOpt[UserId](F.id).flatMap { id =>
          obj.int("gs").map { id -> _ }
        })

  def random: Fu[Option[Game]] =
    coll
      .find(Query.variantStandard)
      .sort(Query.sortCreated)
      .skip(ThreadLocalRandom.nextInt(1000))
      .one[Game]

  def lastGameBetween(u1: UserId, u2: UserId, since: Instant): Fu[Option[Game]] =
    coll.one[Game](
      $doc(
        F.playerUids.$all(List(u1, u2)),
        F.createdAt.$gt(since)
      )
    )

  def lastGamesBetween(u1: User, u2: User, since: Instant, nb: Int): Fu[List[Game]] =
    List(u1, u2)
      .forall(_.count.game > 0)
      .so(
        coll.secondary.list[Game](
          $doc(
            F.playerUids.$all(List(u1.id, u2.id)),
            F.createdAt.$gt(since)
          ),
          nb
        )
      )

  def getSourceAndUserIds(id: GameId): Fu[(Option[Source], List[UserId])] =
    coll
      .one[Bdoc]($id(id), $doc(F.playerUids -> true, F.source -> true))
      .dmap:
        _.fold(none[Source] -> List.empty[UserId]): doc =>
          (doc.int(F.source).flatMap(Source.apply), ~doc.getAsOpt[List[UserId]](F.playerUids))

  def recentAnalysableGamesByUserId(userId: UserId, nb: Int): Fu[List[Game]] =
    coll
      .find(
        Query.finished
          ++ Query.ranked
          ++ Query.user(userId)
          ++ Query.turnsGt(20)
      )
      .sort(Query.sortCreated)
      .cursor[Game](ReadPref.sec)
      .list(nb)

  // expensive, enumerates all the player's games
  def swissIdsOf(id: UserId): Fu[Set[SwissId]] =
    coll.distinctEasy[SwissId, Set](F.swissId, Query.user(id) ++ F.swissId.$exists(true))

object GameRepo:
  case class Preview(game: LightGame, fen: String, names: ByColor[Option[String]], isBeingPlayed: Boolean)
