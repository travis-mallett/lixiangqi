package lila.challenge

import cats.derived.*
import chess.format.Fen
import chess.variant.Variant
import chess.{ Color, Rated, Speed }
import reactivemongo.api.bson.Macros.Annotations.Key
import scalalib.ThreadLocalRandom
import scalalib.model.Days

import lila.core.challenge as hub
import lila.core.game.GameRule
import lila.core.game.MoveTimeLimit
import lila.core.i18n.I18nKey
import lila.core.id.{ GameAnyId, GameFullId, GamePlayerId }
import lila.core.user.{ GameUser, WithPerf }
import lila.rating.PerfType

case class Challenge(
    @Key("_id") id: ChallengeId,
    status: Challenge.Status,
    variant: Variant,
    initialFen: Option[Fen.Full],
    timeControl: Challenge.TimeControl,
    rated: Rated,
    colorChoice: Challenge.ColorChoice,
    finalColor: Color,
    challenger: Challenge.Challenger,
    destUser: Option[Challenge.Challenger.Registered],
    rematchOf: Option[GameId],
    createdAt: Instant,
    seenAt: Option[Instant], // None for open challenges, so they don't sweep
    expiresAt: Instant,
    open: Option[Challenge.Open] = None,
    name: Option[String] = None,
    declineReason: Option[Challenge.DeclineReason] = None,
    rules: Set[GameRule] = Set.empty,
    ruleset: Option[lila.xiangqi.adjudication.Ruleset] = None,
    gameVariant: lila.xiangqi.GameVariant = lila.xiangqi.GameVariant.Xiangqi
) extends hub.Challenge:

  import Challenge.*

  def effectiveRuleset = ruleset.getOrElse(gameVariant.defaultRuleset)

  def gameId = id.into(GameId)

  def challengerUserId = challengerUser.map(_.id)
  def challengerIsOpen = challenger match
    case Challenger.Open => true
    case _ => false

  def userIds = List(challengerUserId, destUserId).flatten

  def daysPerTurn = timeControl match
    case TimeControl.Correspondence(d) => d.some
    case _ => none
  def accountTrack =
    lila.core.rank.RankTrackId.forMode(lila.core.rank.RankTrackId.of(gameVariant), daysPerTurn.isDefined)
  def unlimited = timeControl == TimeControl.Unlimited

  def openDest = destUser.isEmpty
  def online = status == Status.Created
  def active = online || status == Status.Offline
  def canceled = status == Status.Canceled
  def declined = status == Status.Declined
  def accepted = status == Status.Accepted

  def setChallenger(u: GameUser, secret: Option[String]) =
    copy(
      challenger =
        u.map(toRegistered).orElse(secret.map(Challenger.Anonymous.apply)).getOrElse(Challenger.Open)
    )
  def setDestUser(u: WithPerf) = copy(destUser = toRegistered(u).some)

  def speed = speedOf(timeControl)

  def notableInitialFen: Option[Fen.Full] =
    variant.fromPosition.option(initialFen).flatten

  def isCustomPosition = notableInitialFen.isDefined

  def isOpen = open.isDefined

  def isMine(user: Option[UserId], anonSecret: Option[String]): Boolean = challenger match
    case Challenger.Registered(id, _) => user.contains(id)
    case Challenger.Anonymous(secret) => anonSecret.contains(secret)
    case Challenger.Open => false

  def isFor(anonSecret: Option[String])(using me: Option[Me]): Boolean =
    destUserId.forall(dest => me.exists(_.is(dest))) && !isMine(me.map(_.userId), anonSecret)

  def joiningColor(requested: Option[Color])(using me: Option[Me]): Option[Color] =
    open
      .flatMap(_.userIds)
      .fold(requested): (first, second) =>
        me.flatMap: player =>
          if player.is(first) then Color.white.some
          else if player.is(second) then Color.black.some
          else none

  def seatTaken(requested: Option[Color])(using Option[Me]): Boolean =
    !challengerIsOpen && joiningColor(requested).map(ColorChoice.apply).has(colorChoice)

  // Once someone claims an open invitation the stored choice belongs to that player.
  def seatFor(direction: Option[Direction], requested: Option[Color])(using Option[Me]): Option[ColorChoice] =
    direction.flatMap: dir =>
      if dir == Direction.In && (open.exists(!_.canJoin) || seatTaken(requested)) then none
      else if challengerIsOpen then joiningColor(requested).fold(ColorChoice.Random)(ColorChoice.apply).some
      else colorChoice.forDirection(dir).some

  lazy val perfType = perfTypeOf(variant, timeControl)

  def anyDeclineReason = declineReason | DeclineReason.default

  def declineWith(reason: DeclineReason) = copy(
    status = Status.Declined,
    declineReason = reason.some
  )

  def cancel = copy(status = Status.Canceled)

  def isBoardCompatible: Boolean = speed >= Speed.Blitz
  def isBotCompatible: Boolean = speed >= Speed.Bullet

  def nonEmptyRules = rules.nonEmpty.option(rules)

  // The invitation is public. Only the original challenger may recover their
  // guest access. The other player must already have a game cookie or a matching account.
  def participantPov(
      game: Game,
      user: Option[UserId],
      anonSecret: Option[String],
      guest: Option[GamePlayerId]
  ): Option[Pov] =
    if !accepted || challengerIsOpen || game.id != gameId then none
    else
      val owner = game.pov(finalColor)
      if owner.player.userId != challengerUserId || !destUserId.forall(owner.opponent.userId.contains) then
        none
      else if isMine(user, anonSecret) then (!owner.player.isAi).option(owner)
      else
        val id = guest.fold(gameId.into(GameAnyId))(playerId => GameFullId(gameId, playerId).anyId)
        Pov.forPlayer(game, id, user).filter(_.color != finalColor)

object Challenge:

  export hub.Challenge.*

  enum Status(val id: Int):
    val name = Status.this.toString.toLowerCase

    case Created extends Status(10)
    case Offline extends Status(15)
    case Canceled extends Status(20)
    case Declined extends Status(30)
    case Accepted extends Status(40)

  object Status:
    val byId = values.mapBy(_.id)

  enum DeclineReason(val trans: I18nKey):
    val key = DeclineReason.this.toString.toLowerCase

    case Generic extends DeclineReason(I18nKey.challenge.declineGeneric)
    case Later extends DeclineReason(I18nKey.challenge.declineLater)
    case TooFast extends DeclineReason(I18nKey.challenge.declineTooFast)
    case TooSlow extends DeclineReason(I18nKey.challenge.declineTooSlow)
    case TimeControl extends DeclineReason(I18nKey.challenge.declineTimeControl)
    case Rated extends DeclineReason(I18nKey.challenge.declineRated)
    case Casual extends DeclineReason(I18nKey.challenge.declineCasual)
    case Standard extends DeclineReason(I18nKey.challenge.declineStandard)
    case Variant extends DeclineReason(I18nKey.challenge.declineVariant)
    case NoBot extends DeclineReason(I18nKey.challenge.declineNoBot)
    case OnlyBot extends DeclineReason(I18nKey.challenge.declineOnlyBot)

  object DeclineReason:

    val default = Generic
    val all = values.toList
    val byKey = values.mapBy(_.key)
    val allExceptBot = all.filterNot(r => r == NoBot || r == OnlyBot)
    def apply(key: String) = all.find { d => d.key == key.toLowerCase || d.trans.value == key } | Generic

  enum ColorChoice(val trans: I18nKey) derives Eq:
    case Random extends ColorChoice(I18nKey.site.randomColor)
    case White extends ColorChoice(I18nKey.site.white)
    case Black extends ColorChoice(I18nKey.site.black)

    def forDirection(direction: Direction): ColorChoice = (direction, this) match
      case (Direction.In, White) => Black
      case (Direction.In, Black) => White
      case _ => this

    def label(variant: lila.xiangqi.GameVariant): I18nKey =
      import lila.xiangqi.GameVariant
      (variant, this) match
        case (GameVariant.Banqi, White) => I18nKey.site.banqiYouPlayFirst
        case (GameVariant.Banqi, Black) => I18nKey.site.banqiYouPlaySecond
        case (GameVariant.Banqi, Random) => I18nKey.site.banqiRandomSeat
        case (GameVariant.Janggi, White) => I18nKey.site.janggiCho
        case (GameVariant.Janggi, Black) => I18nKey.site.janggiHan
        case _ => trans

  object ColorChoice:
    def apply(c: Color) = c.fold[ColorChoice](White, Black)

  case class Open(userIds: Option[(UserId, UserId)]):
    def userIdList = userIds.map { (u1, u2) => List(u1, u2) }
    def canJoin(using me: Option[Me]) =
      userIdList.forall(ids => me.exists(me => ids.exists(me.is(_))))

  private def speedOf(timeControl: TimeControl) = timeControl match
    case TimeControl.Clock(config, _) => Speed(config)
    case _ => Speed.Correspondence

  private def perfTypeOf(variant: Variant, timeControl: TimeControl): PerfType =
    lila.rating.PerfType(variant, speedOf(timeControl))

  def toRegistered(u: WithPerf): Challenger.Registered =
    Challenger.Registered(u.id, u.rank.flatMap(_.publicCode))

  def randomColor = Color.fromWhite(ThreadLocalRandom.nextBoolean())

  def makeTimeControl(
      clock: Option[chess.Clock.Config],
      days: Option[Days],
      moveTimeLimit: Option[MoveTimeLimit] = None
  ): TimeControl =
    clock
      .map(TimeControl.Clock(_, moveTimeLimit))
      .orElse(days.map(TimeControl.Correspondence.apply))
      .getOrElse(TimeControl.Unlimited)

  def make(
      gameId: GameId,
      variant: Variant,
      initialFen: Option[Fen.Full],
      timeControl: TimeControl,
      rated: Rated,
      color: String,
      challenger: Challenger,
      destUser: GameUser,
      rematchOf: Option[GameId],
      name: Option[String] = None,
      openToUserIds: Option[(UserId, UserId)] = None,
      rules: Set[GameRule] = Set.empty,
      expiresAt: Option[Instant] = None,
      ruleset: lila.xiangqi.adjudication.Ruleset,
      gameVariant: lila.xiangqi.GameVariant
  ): Challenge =
    require(gameVariant.supportsRuleset(ruleset), s"Invalid rules for ${gameVariant.name}")
    require(
      gameVariant.validDuelPosition(variant.fromPosition, initialFen.map(_.value)),
      s"Invalid position for ${gameVariant.name}"
    )
    val (colorChoice, finalColor) = color match
      case "white" => ColorChoice.White -> chess.White
      case "black" => ColorChoice.Black -> chess.Black
      case _ => ColorChoice.Random -> randomColor
    val finalRated = rated.map(requested =>
      requested && challenger.isInstanceOf[Challenger.Registered] && variant.standard &&
        initialFen.isEmpty && rules.isEmpty && ruleset == gameVariant.defaultRuleset &&
        colorChoice == ColorChoice.Random && (timeControl match
          case TimeControl.Clock(config, limit) =>
            lila.core.game.RankedGame
              .matchesClock(lila.core.rank.RankTrackId.of(gameVariant), Some(config), limit)
          case _ => false)
    )
    val isOpen = challenger == Challenge.Challenger.Open
    new Challenge(
      id = gameId.into(ChallengeId),
      status = Status.Created,
      variant = variant,
      gameVariant = gameVariant,
      initialFen = variant.fromPosition.option(initialFen).flatten,
      timeControl = timeControl,
      rated = finalRated,
      colorChoice = colorChoice,
      finalColor = finalColor,
      challenger = challenger,
      destUser = destUser.map(toRegistered),
      rematchOf = rematchOf,
      createdAt = nowInstant,
      seenAt = (!isOpen).option(nowInstant),
      expiresAt = expiresAt | {
        if isOpen then nowInstant.plusDays(1) else inTwoWeeks
      },
      open = isOpen.option(Open(openToUserIds)),
      name = name,
      rules = rules,
      ruleset = Some(ruleset)
    )
