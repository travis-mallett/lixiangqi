package lila.setup

import chess.{ Clock, Rated }
import chess.format.Fen
import chess.variant.Variant
import play.api.data.*
import play.api.data.Forms.*
import scalalib.model.Days

import lila.common.Form as LilaForm
import lila.common.Form.{ *, given }

object SetupForm:

  import Mappings.*

  private val adjudicationRules = "ruleset" -> optional(text)

  private val nativeVariant = "gameVariant" -> optional(
    text.verifying(
      "validation:unsupportedTwoPlayerGameVariant",
      v => lila.xiangqi.GameVariant.fromKey(v).exists(_.playerCount == 2)
    )
  )

  def aiFilled(fen: Option[Fen.Full]): Form[AiConfig] =
    ai.fill(fen.foldLeft(AiConfig.default): (config, f) =>
      config.copy(fen = f.some, variant = chess.variant.FromPosition))

  lazy val ai = Form:
    mapping(
      "variant" -> aiVariants,
      "timeMode" -> timeMode,
      "time" -> time,
      "increment" -> increment,
      moveTimeLimit,
      "days" -> days,
      "level" -> level,
      "color" -> color,
      "fen" -> fenField,
      adjudicationRules,
      nativeVariant
    )(AiConfig.from)(_.>>)
      .verifying("validation:invalidRulesForThisVariant", _.resolvedRuleset.isRight)
      .verifying("invalidFen", _.validFen)
      .verifying(
        "validation:unsupportedVariantLevel",
        c => c.gameVariant == lila.xiangqi.GameVariant.Xiangqi || (1 to 10).contains(c.level)
      )
      .verifying("validation:timePerMoveRequiresARealTimeClock", _.validMoveTimeLimit)
      .verifying("validation:canTPlayThatTimeControlFromAPosition", _.timeControlFromPosition)

  def friendFilled(fen: Option[Fen.Full])(using Option[Me]): Form[FriendConfig] =
    friend.fill(fen.foldLeft(FriendConfig.default): (config, f) =>
      config.copy(fen = f.some, variant = chess.variant.FromPosition))

  lazy val mobileAi = Form:
    ai.mapping
      .verifying(
        "validation:unsupportedDifficulty",
        c =>
          if c.gameVariant != lila.xiangqi.GameVariant.Xiangqi then (1 to 10).contains(c.level)
          else lila.core.game.AiLevel.customLevels.contains(c.level)
      )
      .verifying("validation:invalidClock", _.validClock)

  def friend(using me: Option[Me]) = Form:
    mapping(
      "variant" -> variantWithFenAndVariants,
      "timeMode" -> timeMode,
      "time" -> time,
      "increment" -> increment,
      moveTimeLimit,
      "days" -> days,
      "color" -> color,
      "fen" -> fenField,
      adjudicationRules,
      nativeVariant,
      "rated" -> boolean.into[Rated]
    )(FriendConfig.from)(_.>>)
      .verifying(
        "validation:ratedChallengesRequireAMemberAndTheVariantPoolSettings",
        c => c.rated.no || (me.exists(m => m.rankable && !m.isBot) && c.validRated)
      )
      .verifying("validation:invalidClock", _.validClock)
      .verifying("validation:timePerMoveRequiresARealTimeClock", _.validMoveTimeLimit)
      .verifying("validation:invalidSpeed", _.validSpeed(me.exists(_.isBot)))
      .verifying("validation:canTCreateRatedUnlimitedGame", !_.isRatedUnlimited)
      .verifying("validation:invalidRulesForThisVariant", _.resolvedRuleset.isRight)
      .verifying("invalidFen", _.validFen)

  def hookFilled(timeModeString: Option[String])(using me: Option[Me]): Form[HookConfig] =
    hook.fill(HookConfig.default(me.isDefined).withTimeModeString(timeModeString))

  def hook(using @annotation.unused me: Option[Me]) = Form:
    mapping(
      "variant" -> variantWithVariants,
      "timeMode" -> timeMode,
      "time" -> time,
      "increment" -> increment,
      moveTimeLimit,
      "days" -> days,
      "color" -> lila.common.Form.empty[String],
      nativeVariant,
      adjudicationRules
    )((v, tm, t, i, ml, d, c, gv, rules) => HookConfig.from(v, tm, t, i, ml, d, c, gv) -> rules)(pair =>
      pair._1.>>.map(_ :* pair._2)
    )
      .verifying(
        "validation:lobbyGamesUseTheVariantSDefaultRules",
        (c, rules) => rules.forall(_ == c.gameVariant.defaultRuleset.key)
      )
      .transform[HookConfig](_._1, _ -> None)
      .verifying("validation:invalidClock", _.validClock)
      .verifying("validation:timePerMoveRequiresARealTimeClock", _.validMoveTimeLimit)
      .verifying("validation:canTCreateRatedUnlimitedGame", !_.isRatedUnlimited)

  private lazy val boardApiHookBase: Mapping[HookConfig] =
    mapping(
      "time" -> optional(time),
      "increment" -> optional(increment),
      moveTimeLimit,
      "days" -> optional(days),
      "variant" -> optional(boardApiVariantKeys),
      "color" -> optional(color),
      "gameVariant" -> optional(text.verifying(_ == lila.xiangqi.GameVariant.Xiangqi.key)),
      "ruleset" -> optional(text.verifying(_ == lila.xiangqi.GameVariant.Xiangqi.defaultRuleset.key))
    )((t, i, ml, d, v, c, _, _) =>
      HookConfig(
        variant = Variant.orDefault(v),
        timeMode = if d.isDefined then TimeMode.Correspondence else TimeMode.RealTime,
        time = t | 10,
        increment = i | Clock.IncrementSeconds(5),
        moveTimeLimit = ml,
        days = d | Days(7),
        color = lila.lobby.TriColor.orDefault(c)
      )
    )(_ => none)
      .verifying("validation:invalidClock", _.validClock)
      .verifying("validation:timePerMoveRequiresARealTimeClock", _.validMoveTimeLimit)

  def boardApiHook(allowFastGames: Boolean) = Form:
    boardApiHookBase.verifying(
      "validation:invalidTimeControl",
      hook =>
        allowFastGames || hook.makeClock.exists(
          lila.core.game.isBoardCompatible
        ) || hook.makeDaysPerTurn.isDefined
    )

  def toFriend = Form(single("username" -> lila.common.Form.username.historicalField))

  object api extends lila.core.setup.SetupForm:

    lazy val clockMapping =
      mapping(
        "limit" -> number.into[Clock.LimitSeconds].verifying(ApiConfig.clockLimitSeconds.contains),
        "increment" -> increment
      )(Clock.Config.apply)(unapply)
        .verifying("validation:invalidClock", _.estimateTotalTime.nonZero)

    lazy val clock = "clock" -> optional(clockMapping)

    lazy val moveTimeLimit = Mappings.moveTimeLimit

    lazy val optionalDays = "days" -> optional(days)

    lazy val variant =
      "variant" -> optional(typeIn(Set(chess.variant.Standard.key, chess.variant.FromPosition.key)))

    lazy val message = "message" -> optional(
      nonEmptyText(maxLength = 8_000).verifying(
        "validation:challengeMessageRequiresGameUrl",
        _.contains("{game}")
      )
    )

    val rules = "rules" -> optional:
      import lila.core.game.GameRule
      lila.common.Form.strings
        .separator(",")
        .verifying(_.forall(GameRule.byKey.contains))
        .transform[Set[GameRule]](rs => rs.flatMap(GameRule.byKey.get).toSet, _.map(_.toString).toList)

    def user(using from: Me) =
      Form(challengeMapping.verifying("validation:invalidSpeed", _.validSpeed(from.isBot)))

    def admin = Form(challengeMapping)

    private val challengeMapping =
      mapping(
        variant,
        clock,
        moveTimeLimit,
        optionalDays,
        "rated" -> boolean.into[Rated],
        "color" -> optional(color),
        "fen" -> fenField,
        message,
        "keepAliveStream" -> optional(boolean),
        rules,
        "onlyIfOpponentFollowsMe" -> optional(boolean),
        adjudicationRules,
        nativeVariant
      )(ApiConfig.from)(_ => none)
        .verifying("validation:invalidRulesForThisVariant", _.resolvedRuleset.isRight)
        .verifying("invalidFen", _.validFen)
        .verifying("validation:timePerMoveRequiresAClock", _.validMoveTimeLimit)
        .verifying("can't be rated", _.validRated)

    lazy val ai = Form:
      mapping(
        "level" -> level,
        variant,
        clock,
        moveTimeLimit,
        optionalDays,
        "color" -> optional(color),
        "fen" -> fenField,
        adjudicationRules,
        nativeVariant
      )(ApiAiConfig.from)(_ => none)
        .verifying(
          "validation:unsupportedVariantLevel",
          c => c.gameVariant == lila.xiangqi.GameVariant.Xiangqi || (1 to 10).contains(c.level)
        )
        .verifying("validation:invalidRulesForThisVariant", _.resolvedRuleset.isRight)
        .verifying("invalidFen", _.validFen)
        .verifying("validation:timePerMoveRequiresAClock", _.validMoveTimeLimit)

    def open(isAdmin: Boolean) = Form:
      openMapping.verifying(
        "validation:theNoabortRuleIsNowRestrictedToChallengeAdministrators",
        d => !d.rules.contains(lila.core.game.GameRule.noAbort) || isAdmin
      )

    private lazy val openMapping = mapping(
      "name" -> optional(LilaForm.cleanNonEmptyText(maxLength = 200)),
      variant,
      clock,
      moveTimeLimit,
      optionalDays,
      "rated" -> boolean.into[Rated],
      "fen" -> fenField,
      "users" -> optional:
        LilaForm.strings
          .separator(",")
          .verifying("validation:mustBe2UsernamesWhiteAndBlack", _.sizeIs == 2)
          .transform[List[UserStr]](UserStr.from(_), UserStr.raw(_))
      ,
      rules,
      "expiresAt" -> optional:
        inTheFuture(ISOInstantOrTimestamp.mapping)
          .verifying("validation:openChallengesMustExpireWithin2Weeks", _.isBefore(nowInstant.plusWeeks(2)))
      ,
      adjudicationRules,
      nativeVariant
    )(OpenConfig.from)(_ => none)
      .verifying("validation:invalidRulesForThisVariant", _.resolvedRuleset.isRight)
      .verifying("invalidFen", _.validFen)
      .verifying("validation:timePerMoveRequiresAClock", _.validMoveTimeLimit)
      .verifying("validation:onlyThe15MinuteXiangqiPoolIsRanked", _.rated.no)
