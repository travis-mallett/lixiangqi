package lila.core
package game

import _root_.chess.format.pgn.SanStr
import _root_.chess.variant.{ Standard, Variant }
import _root_.chess.{
  ByColor,
  Centis,
  Clock,
  Color,
  CorrespondenceClock,
  Rated,
  Ply,
  Speed,
  Status,
  Outcome,
  IntRating
}
import scalalib.model.Days

import lila.core.id.{ GameFullId, GameId, GamePlayerId }
import lila.core.perf.PerfKey
import lila.core.rank.RankTrackId
import lila.core.user.User
import lila.core.userId.{ UserId, UserIdOf }
import lila.core.game.ClockHistory.bothClockStates
import lila.xiangqi.Xiangqi

case class Game(
    id: GameId,
    players: ByColor[Player],
    xiangqi: Xiangqi.Game,
    clock: Option[Clock],
    moveTimeLimit: Option[MoveTimeLimit] = None,
    moveTimePaused: Boolean = false,
    startedAtPly: Ply = Ply.initial,
    loadClockHistory: Clock => Option[ClockHistory] = _ => ClockHistory.empty.some,
    status: Status,
    daysPerTurn: Option[Days],
    binaryMoveTimes: Option[Array[Byte]] = None,
    rated: Rated = Rated.default,
    rankTrack: Option[RankTrackId] = None,
    bookmarks: Int = 0,
    createdAt: Instant = nowInstant,
    movedAt: Instant = nowInstant,
    completedAt: Option[Instant] = None,
    metadata: GameMetadata,
    abortedBy: Option[Color] = None,
    variant: Variant = Standard
):

  require(moveTimeLimit.isEmpty || clock.isDefined, "A move-time limit requires a real-time clock")
  require(!moveTimePaused || moveTimeLimit.isDefined, "A paused move-time limit requires a policy")
  require(rankTrack.isEmpty || rated.yes, "A rank track requires a ranked game")

  export metadata.{ tournamentId, simulId, swissId, drawOffers, source, pgnImport, hasRule }
  export players.{ white as whitePlayer, black as blackPlayer, apply as player }

  def position = xiangqi.state
  def nativeVariant = xiangqi.variant
  def isBanqi = xiangqi.isBanqi
  def hasReveals = xiangqi.hasReveals
  def isJieqi = xiangqi.isJieqi
  def visibleCaptures = lila.xiangqi.Jieqi.captures(xiangqi, revealConcealed = finishedOrAborted)
  def visibleStates = lila.xiangqi.Jieqi.publicStates(xiangqi, revealConcealed = finishedOrAborted)
  def ply = Ply(xiangqi.state.ply)

  // Each move and each undo advances the revision by one. Returning to the
  // identical position must never make an old move request current again.
  def moveRevision: Int = ply.value + 2 * metadata.rewoundPlies
  def sans = xiangqi.wxf.map(SanStr.apply)
  def turnColor = if xiangqi.state.turn == Xiangqi.Side.Red then Color.White else Color.Black
  def janggiSetupColor = xiangqi.janggiSetup.map(side => Color.fromWhite(side.red))
  // Formation choices advance independently of the board's side to move.
  def actionColor = janggiSetupColor.getOrElse(turnColor)
  def clockColor = if hasCorrespondenceClock then actionColor else turnColor
  lazy val clockHistory = clock.flatMap(loadClockHistory)

  def player[U: UserIdOf](user: U): Option[Player] = players.find(_.isUser(user))
  def opponentOf[U: UserIdOf](user: U): Option[Player] = player(user).map(opponent)

  def player: Player = players(turnColor)
  def playerById(playerId: GamePlayerId): Option[Player] = players.find(_.id == playerId)

  def hasUserIds(userId1: UserId, userId2: UserId) =
    hasUserId(userId1) && hasUserId(userId2)

  def hasUserId(userId: UserId) = players.exists(_.userId.has(userId))

  def userIdPair: ByColor[Option[UserId]] = players.map(_.userId)

  def opponent(p: Player): Player = opponent(p.color)
  def opponent(c: Color): Player = player(!c)

  lazy val naturalOrientation =
    Color.fromWhite(players.reduce(_.before(_)))

  def turnOf(p: Player): Boolean = p == player
  def turnOf(c: Color): Boolean = c == turnColor
  def turnOf(u: User): Boolean = player(u).exists(turnOf)
  def playableBy(c: Color): Boolean = started && playable && xiangqi.janggiSetup.isEmpty && turnOf(c)

  def playedPlies: Ply = ply - startedAtPly

  def flagged = (status == Status.Outoftime).option(clockColor)

  def fullIdOf(player: Player): Option[GameFullId] =
    players.contains(player).option(GameFullId(s"$id${player.id}"))

  def fullIdOf(color: Color) = GameFullId(s"$id${player(color).id}")

  def fullIds: ByColor[GameFullId] = ByColor(fullIdOf)

  export tournamentId.isDefined as isTournament
  export simulId.isDefined as isSimul
  export swissId.isDefined as isSwiss
  def isMandatory = isTournament || isSimul || isSwiss
  def nonMandatory = !isMandatory
  def canTakebackOrAddTime = !isMandatory

  // we can't rely on the clock,
  // because if moretime was given,
  // elapsed time is no longer representing the game duration
  def durationSeconds: Option[Int] =
    val seconds = movedAt.toSeconds - createdAt.toSeconds
    (seconds < 60 * 60 * 12).option( // no way it lasted more than 12 hours, come on.
      seconds.toInt
    )

  def bothClockStates: Option[Vector[Centis]] = clockHistory.map(_.bothClockStates(startColor))

  def sansOf(color: Color): Vector[SanStr] =
    val pivot = if color == startColor then 0 else 1
    sans.zipWithIndex.collect:
      case (e, i) if (i % 2) == pivot => e

  // not UCI. Only for lastMove display purposes.
  def lastMoveKeys: Option[String] =
    xiangqi.moves.lastOption.map(_.value)

  def updatePlayer(color: Color, f: Player => Player) =
    copy(players = players.update(color, f))

  def start =
    if started then this
    else if position.ended then
      val winner =
        position.gameResult.winner.map(side => if side == Xiangqi.Side.Red then Color.White else Color.Black)
      copy(
        status = if winner.isDefined then Status.Mate else Status.Draw,
        players = winner.fold(players)(c => players.update(c, _.copy(isWinner = Some(true)))),
        clock = clock.map(_.stop),
        rated = Rated.No,
        rankTrack = None
      )
    else
      val startedGame = copy(
        status = Status.Started,
        rated = rated.map(_ && userIds.distinct.size == 2),
        rankTrack = rankTrack.filter(_ => userIds.distinct.size == 2)
      )
      if moveTimeLimit.isDefined && !moveTimePaused then
        startedGame.copy(clock = startedGame.clock.map(_.start))
      else startedGame

  def correspondenceClock: Option[CorrespondenceClock] =
    daysPerTurn.map(d => CorrespondenceClock(d.value, actionColor, movedAt))

  def playableCorrespondenceClock: Option[CorrespondenceClock] =
    if playable then correspondenceClock else none

  def perfKey: PerfKey = PerfKey(variant, speed)

  /** Native competitive identity. Legacy `rated` remains readable for historical games. */
  def ranked: Boolean = rankTrack.isDefined

  def ratingVariant: Variant =
    if isTournament && variant.fromPosition then Standard else variant

  def started = status >= Status.Started

  def aborted = status == Status.Aborted

  def abort = copy(status = Status.Aborted)

  def playable = status < Status.Aborted && !sourceIs(_.Import)

  def aiLevel: Option[Int] = players.find(_.aiLevel)

  def hasAi: Boolean = players.exists(_.isAi)
  def nonAi = !hasAi

  def synthetic = id == GameId("synthetic")

  def aiPov: Option[Pov] = players.findColor(_.isAi).map(pov)

  def swissPreventsDraw = isSwiss && playedPlies < 60
  def rulePreventsDraw = hasRule(_.noEarlyDraw) && playedPlies < 60

  def boosted = ranked && finished && bothPlayersHaveMoved && playedPlies < 10

  def normalVariantStart =
    !variant.fromPosition && !source.has(Source.Position) && nativeVariant.isStartingPosition(
      xiangqi.initialFen
    ) &&
      xiangqi.ruleset == nativeVariant.defaultRuleset && metadata.rules.isEmpty
  def variantAssisted = metadata.assisted || metadata.kidsBotAssisted
  def variantSource = source.fold("")(_.name.toLowerCase)
  def rankedNoStart = !bothPlayersHaveMoved && !isTournament && !isSwiss &&
    (ranked || (lila.xiangqi.VariantPolicy.isCatalogue(nativeVariant) && nonAi &&
      userIds.distinct.size == 2 && !isPgnImport && normalVariantStart && !variantAssisted &&
      lila.core.variantStats.estimateSource(variantSource)))
  def abortable = status == Status.Started && !bothPlayersHaveMoved && nonMandatory
  def abortableByUser = abortable && !hasRule(_.noAbort)

  def berserkable =
    isTournament && clock.exists(_.config.berserkable) && status == Status.Started && playedPlies < 2

  def resignable = playable && !abortable
  def forceResignable =
    resignable && nonAi && hasClock && !isSwiss && !hasRule(_.noClaimWin)
  def forceResignableNow = forceResignable && bothPlayersHaveMoved
  def drawable = playable && !abortable && !swissPreventsDraw && !rulePreventsDraw

  def finished = status >= Status.Mate

  def finishedOrAborted = finished || aborted

  def replayable = isPgnImport || finished || (aborted && bothPlayersHaveMoved)

  def fromPosition =
    variant.fromPosition || xiangqi.initialFen != nativeVariant.startFen || source.has(Source.Position)

  def sourceIs(f: Source.type => Source): Boolean = source contains f(Source)
  def lobbyOrPool = source.exists(s => s == Source.Lobby || s == Source.Pool)

  def winner: Option[Player] = players.find(_.isWinner | false)

  def loser: Option[Player] = winner.map(opponent)

  def winnerColor: Option[Color] = winner.map(_.color)

  /** Recorded adjudication includes resignations, time forfeits, and agreed draws. */
  def recordedResult: lila.xiangqi.Xiangqi.Result =
    import lila.xiangqi.Xiangqi.Result
    if !finished then Result.Ongoing
    else winnerColor.fold(Result.Draw)(color => if color.white then Result.RedWin else Result.BlackWin)
  def outcome: Option[Outcome] = finished.option(Outcome(winnerColor))

  def winnerUserId: Option[UserId] = winner.flatMap(_.userId)

  def loserUserId: Option[UserId] = loser.flatMap(_.userId)

  def wonBy(c: Color): Option[Boolean] = winner.map(_.color == c)

  def drawn = finished && winner.isEmpty

  def outoftime(withGrace: Boolean): Boolean =
    if isCorrespondence then outoftimeCorrespondence else outoftimeClock(withGrace)

  private def outoftimeClock(withGrace: Boolean): Boolean =
    clock.exists: c =>
      started && playable && {
        c.outOfTime(turnColor, withGrace) || moveTimeOut(c, withGrace) || {
          !c.isRunning && c.players.exists(_.elapsed.centis > 0)
        }
      }

  private def moveTimeOut(clock: Clock, withGrace: Boolean): Boolean =
    currentMoveLimit.exists: limit =>
      currentMoveElapsed(clock).exists: elapsed =>
        val grace =
          if withGrace then clock.players(turnColor).lag.quota.atMost(Centis.ofSeconds(2))
          else Centis(0)
        elapsed - grace >= limit

  def moveTimeOutAfterCompensation(compensatedLag: Option[Centis]): Boolean =
    (for
      limit <- currentMoveLimit
      clk <- clock
      elapsed <- currentMoveElapsed(clk)
    yield elapsed - compensatedLag.getOrElse(Centis(0)) >= limit).getOrElse(false)

  def moveTimeRemaining: Option[Centis] =
    for
      limit <- currentMoveLimit
      clk <- clock
      elapsed <- currentMoveElapsed(clk)
    yield (limit - elapsed).nonNeg

  def currentMoveLimit: Option[Centis] =
    moveTimeLimit
      .filterNot(_ => moveTimePaused)
      .map(l => Centis.ofSeconds(l.limitForMove(playerMoves(turnColor) + 1)))

  private def currentMoveElapsed(clock: Clock): Option[Centis] =
    clock.timer.map(clock.timestamper.toNow)

  /** Time until the player flags from either their bank or the current move ceiling. */
  def effectiveClockRemaining(color: Color): Option[Centis] =
    clock.map: clk =>
      val bank = clk.remainingTime(color)
      if color == turnColor then moveTimeRemaining.fold(bank)(remaining => bank.atMost(remaining))
      else bank

  private def outoftimeCorrespondence: Boolean =
    playableCorrespondenceClock.exists(_.outoftime(actionColor))

  def isCorrespondence = speed == Speed.Correspondence
  def isSpeed(s: Speed) = speed == s

  def hasClock = clock.isDefined
  def clockConfig = clock.map(_.config)
  def speed = Speed(clockConfig)

  def hasCorrespondenceClock = daysPerTurn.isDefined

  def isUnlimited = !hasClock && !hasCorrespondenceClock

  def playerWhoDidNotMove: Option[Player] =
    janggiSetupColor
      .map(color => player(color))
      .orElse {
        if playedPlies == Ply.initial then player(startColor).some
        else if playedPlies == Ply.initial.next then player(!startColor).some
        else none
      }
      .filterNot(winner.contains)

  def bothPlayersHaveMoved = playedPlies > 1

  def startColor = startedAtPly.turn

  def playerMoves(color: Color): Int =
    if color == startColor
    then (playedPlies.value + 1) / 2
    else playedPlies.value / 2

  def playerHasMoved(color: Color) = playerMoves(color) > 0

  def isBeingPlayed = !isPgnImport && !finishedOrAborted

  def forecastable =
    (isCorrespondence || isUnlimited) && !isBanqi && xiangqi.janggiSetup.isEmpty && started && playable

  def userIds: List[UserId] = players.flatMap(_.userId)

  def twoUserIds: Option[PairOf[UserId]] = for
    w <- whitePlayer.userId
    b <- blackPlayer.userId
    if w != b
  yield w -> b

  def averageUsersRating: Option[IntRating] = players.flatMap(_.rating) match
    case a :: b :: Nil => Some((a + b).map(_ / 2))
    case a :: Nil => Some((a + IntRating(1500)).map(_ / 2))
    case _ => None

  def isPgnImport = pgnImport.isDefined

  def hasFewerMovesThanExpected = playedPlies <= reasonableMinimumNumberOfMoves(variant)

  def pov(c: Color) = Pov(this, c)
  def povs: ByColor[Pov] = ByColor(pov)

  override def toString = s"""Game($id)"""
end Game
