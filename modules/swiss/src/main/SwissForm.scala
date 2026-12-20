package lila.swiss

import chess.Clock.{ Config as ClockConfig, IncrementSeconds, LimitSeconds }
import chess.Speed
import chess.format.Fen
import chess.variant.Variant
import play.api.data.*
import play.api.data.Forms.*

import lila.common.Form.{ *, given }
import lila.core.i18n.{ I18nKey as trans, Translate }
import lila.core.perm.Granter
import lila.gathering.GatheringClock

final class SwissForm(using mode: play.api.Mode):

  import SwissForm.*

  def form(minRounds: Int = 3)(using me: Me) =
    val manager = Granter(_.ManageTournament)
    Form(
      mapping(
        "name" -> optional(eventName(2, 30, me.isVerifiedOrAdmin)),
        "clock" -> mapping(
          "limit" -> number.into[LimitSeconds].verifying(clockLimits.contains),
          "increment" -> number(min = 0, max = 120).into[IncrementSeconds]
        )(ClockConfig.apply)(unapply)
          .verifying("validation:invalidClock", _.estimateTotalSeconds > 0),
        "startsAt" -> optional(inTheFuture(ISOInstantOrTimestamp.mapping)),
        "variant" -> optional(typeIn(Set(chess.variant.Standard.key))),
        "nbRounds" -> number(min = minRounds, max = 100),
        "description" -> optional(cleanNonEmptyText),
        "payouts" -> (if manager then optional(cleanNonEmptyText.into[Payouts]) else ignored(none)),
        "position" -> optional(
          lila.common.Form.fen.mapping.verifying(
            "validation:invalidPosition",
            fen => lila.xiangqi.XiangqiRules.validateStandardPosition(fen.value).isRight
          )
        ),
        "chatFor" -> optional(numberIn(chatPermissions.map(_._1))),
        "roundInterval" -> optional(numberIn(roundIntervals)),
        "password" -> optional(cleanNonEmptyText),
        "conditions" -> SwissCondition.form.all,
        "forbiddenPairings" -> optional(
          cleanNonEmptyText.verifying(
            lila.common.Form.localizedError[String](
              "validation:tooManyForbiddenPairings",
              Swiss.maxForbiddenPairings
            )(str => str.linesIterator.size <= Swiss.maxForbiddenPairings)
          )
        ),
        "manualPairings" -> optional(
          cleanNonEmptyText
            .verifying(
              lila.common.Form.localizedError[String](
                "validation:tooManyManualPairings",
                Swiss.maxManualPairings
              )(str => str.linesIterator.size <= Swiss.maxManualPairings)
            )
            .verifying(
              "validation:invalidPairingsMaybeAPlayerIsPairedTwice",
              SwissManualPairing.validate
            )
        )
      )(SwissData.apply)(unapply)
    )

  def create(using Me) =
    form().fill(
      SwissData(
        name = none,
        clock = ClockConfig(LimitSeconds(180), IncrementSeconds(0)),
        startsAt = Some(nowInstant.plusSeconds {
          if mode.isProd then 60 * 10 else 20
        }),
        variant = Variant.default.key.some,
        nbRounds = 7,
        description = none,
        payouts = none,
        position = none,
        chatFor = Swiss.ChatFor.default.some,
        roundInterval = Swiss.RoundInterval.auto.some,
        password = None,
        conditions = SwissCondition.All.empty,
        forbiddenPairings = none,
        manualPairings = none
      )
    )

  def edit(using Me)(s: Swiss) =
    form(s.round.value.atLeast(3)).fill(
      SwissData(
        name = s.name.some,
        clock = s.clock,
        startsAt = s.startsAt.some,
        variant = s.variant.key.some,
        nbRounds = s.settings.nbRounds,
        description = s.settings.description,
        payouts = s.settings.payouts,
        position = s.settings.position,
        chatFor = s.settings.chatFor.some,
        roundInterval = s.settings.roundInterval.toSeconds.toInt.some,
        password = s.settings.password,
        conditions = s.settings.conditions,
        forbiddenPairings = s.settings.forbiddenPairings.nonEmptyOption,
        manualPairings = s.settings.manualPairings.nonEmptyOption
      )
    )

  def nextRound = Form:
    single:
      "date" -> inTheFuture(ISOInstantOrTimestamp.mapping)

object SwissForm:

  val clockLimits = LimitSeconds.from(Seq(0, 15, 30, 45, 60, 90) ++ {
    (120 to 480 by 60) ++ (600 to 2700 by 300) ++ (3000 to 10800 by 600)
  })

  def clockLimitChoices(using Translate) = options(LimitSeconds.raw(clockLimits), GatheringClock.limitLabel)

  val roundIntervals: Seq[Int] =
    Seq(
      Swiss.RoundInterval.auto,
      5,
      10,
      20,
      30,
      45,
      60,
      120,
      180,
      300,
      600,
      900,
      1200,
      1800,
      2700,
      3600,
      24 * 3600,
      2 * 24 * 3600,
      7 * 24 * 3600,
      Swiss.RoundInterval.manual
    )

  def roundIntervalChoices(using Translate) =
    options(
      roundIntervals,
      {
        case Swiss.RoundInterval.auto => trans.study.automatic.txt()
        case Swiss.RoundInterval.manual => trans.swiss.roundsAreStartedManually.txt()
        case s if s < 60 => trans.site.nbSeconds.pluralSameTxt(s)
        case s if s < 3600 => trans.site.nbMinutes.pluralSameTxt(s / 60)
        case s if s < 86400 => trans.site.nbHours.pluralSameTxt(s / 3600)
        case s => trans.site.nbDays.pluralSameTxt(s / 86400)
      }
    )

  private val chatPermissions = List(
    Swiss.ChatFor.NONE -> trans.site.noChat,
    Swiss.ChatFor.LEADERS -> trans.site.onlyTeamLeaders,
    Swiss.ChatFor.MEMBERS -> trans.site.onlyTeamMembers,
    Swiss.ChatFor.ALL -> trans.study.everyone
  )
  def chatForChoices(using Translate) = chatPermissions.map((value, label) => value -> label.txt())

  case class SwissData(
      name: Option[String],
      clock: ClockConfig,
      startsAt: Option[Instant],
      variant: Option[Variant.LilaKey],
      nbRounds: Int,
      description: Option[String],
      payouts: Option[Payouts],
      position: Option[Fen.Full],
      chatFor: Option[Int],
      roundInterval: Option[Int],
      password: Option[String],
      conditions: SwissCondition.All,
      forbiddenPairings: Option[String],
      manualPairings: Option[String]
  ):
    def realVariant = Variant.orDefault(variant)
    def realStartsAt = startsAt | nowInstant.plusMinutes(10)
    def realChatFor = chatFor | Swiss.ChatFor.default
    def realRoundInterval =
      (roundInterval | Swiss.RoundInterval.auto) match
        case Swiss.RoundInterval.auto => autoInterval(clock)
        case i => i.seconds
    def realPosition = position.ifTrue(realVariant.standard)

  def autoInterval(clock: ClockConfig) = {
    import Speed.*
    Speed(clock) match
      case UltraBullet => 5
      case Bullet => 10
      case Blitz if clock.estimateTotalSeconds < 300 => 20
      case Blitz => 30
      case Rapid => 60
      case _ => 300
  }.seconds

  val joinForm = Form(single("password" -> optional(nonEmptyText)))
