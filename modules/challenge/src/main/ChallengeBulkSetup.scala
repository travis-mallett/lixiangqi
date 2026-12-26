package lila.challenge

import cats.mtl.Handle.*
import org.apache.pekko.stream.scaladsl.*
import chess.format.Fen
import chess.variant.{ FromPosition, Variant }
import chess.{ ByColor, Clock, Rated }
import play.api.data.*
import play.api.data.Forms.*
import play.api.libs.json.Json
import scalalib.ThreadLocalRandom
import scalalib.model.Days
import scalalib.net.Bearer

import lila.core.data.Template
import lila.core.game.{ GameRule, MoveTimeLimit }
import lila.xiangqi.{ GameVariant, Xiangqi }
import lila.game.IdGenerator
import lila.oauth.{ EndpointScopes, OAuthScope, OAuthServer }
import lila.common.Form.into

final class ChallengeBulkSetup(setupForm: lila.core.setup.SetupForm):

  import ChallengeBulkSetup.*

  private def timestampInNearFuture = longNumber(
    min = 0,
    max = nowInstant.plusDays(7).toMillis
  )

  def form = Form[BulkFormData](
    mapping(
      "players" -> nonEmptyText
        .verifying("Not enough tokens", t => extractTokenPairs(t).nonEmpty)
        .verifying(s"Too many tokens (max: ${maxGames * 2})", t => extractTokenPairs(t).sizeIs <= maxGames),
      setupForm.variant,
      setupForm.clock,
      setupForm.moveTimeLimit,
      setupForm.optionalDays,
      "fen" -> optional(lila.common.Form.fen.mapping),
      "rated" -> boolean.into[Rated],
      "pairAt" -> optional(timestampInNearFuture),
      "startClocksAt" -> optional(timestampInNearFuture),
      setupForm.message,
      setupForm.rules,
      "gameVariant" -> optional(text),
      "ruleset" -> optional(text)
    ) {
      (
          tokens: String,
          variant: Option[Variant.LilaKey],
          clock: Option[Clock.Config],
          moveTimeLimit: Option[MoveTimeLimit],
          days: Option[Days],
          fen: Option[Fen.Full],
          rated: Rated,
          pairTs: Option[Long],
          clockTs: Option[Long],
          message: Option[String],
          rules: Option[Set[GameRule]],
          requestedVariant: Option[String],
          requestedRules: Option[String]
      ) =>
        BulkFormData(
          tokens,
          Variant.orDefault(variant),
          clock,
          moveTimeLimit,
          days,
          rated,
          pairTs.map(millisToInstant),
          clockTs.map(millisToInstant),
          message.map(Template.apply),
          ~rules,
          fen,
          requestedVariant,
          requestedRules
        ).autoVariant
    }(_ => None)
      .verifying(
        "clock or correspondence days required",
        c => c.clock.isDefined || c.days.isDefined
      )
      .verifying("Time per move requires a clock", c => c.moveTimeLimit.isEmpty || c.clock.isDefined)
      .verifying(
        "Time per move requires a scheduled clock start",
        c => c.moveTimeLimit.isEmpty || c.startClocksAt.isDefined
      )
      .verifying("Invalid bulk game variant, rules or position", _.validSetup)
      .verifying(
        "Tokens must be unique for real-time games (not correspondence)",
        data =>
          data.allowMultiplePairingsPerUser || {
            val tokens = extractTokenPairs(data.tokens).view.flatMap { case (w, b) => Vector(w, b) }.toVector
            tokens.size == tokens.distinct.size
          }
      )
  )

final class ChallengeBulkSetupApi(
    oauthServer: OAuthServer,
    idGenerator: IdGenerator
)(using Executor, org.apache.pekko.stream.Materializer, lila.core.config.RateLimit):

  import ChallengeBulkSetup.*

  private val rateLimit = lila.memo.RateLimit[UserId](
    credits = tenMinuteCredits,
    duration = 10.minutes,
    key = "challenge.bulk"
  )

  def apply(data: BulkFormData, me: User): FuRaise[ScheduleError, ScheduledBulk] =
    Source(extractTokenPairs(data.tokens))
      .mapConcat: (whiteToken, blackToken) =>
        List(whiteToken, blackToken) // flatten now, re-pair later!
      .mapAsync(8): token =>
        allow:
          oauthServer
            .auth(token, OAuthScope.select(_.Challenge.Write).into(EndpointScopes), none)
            .map(Right(_))
        .rescue: err =>
          fuccess(Left(BadToken(token, err)))
      .runFold[Either[List[BadToken], List[UserId]]](Right(Nil)):
        case (Left(bads), Left(bad)) => Left(bad :: bads)
        case (Left(bads), _) => Left(bads)
        case (Right(_), Left(bad)) => Left(bad :: Nil)
        case (Right(users), Right(scoped)) => Right(scoped.me.userId :: users)
      .flatMap:
        case Left(errors) => ScheduleError.BadTokens(errors.reverse).raise
        case Right(allPlayers) =>
          lazy val dups = allPlayers
            .groupBy(identity)
            .view
            .mapValues(_.size)
            .collect:
              case (u, nb) if nb > 1 => u
            .toList
          if !data.allowMultiplePairingsPerUser && dups.nonEmpty
          then ScheduleError.DuplicateUsers(dups).raise
          else
            val pairs = allPlayers.reverse
              .grouped(2)
              .collect { case List(w, b) => (w, b) }
              .toList
            val nbGames = pairs.size
            val rate = if me.isVerifiedOrChallengeAdmin || me.isApiHog then Rate.Elevated else Rate.Standard
            rateLimit(
              me.id,
              ScheduleError.RateLimited(rate.maxGamesPerTenMinutes).raise,
              cost = nbGames * rate.costPerGame
            ):
              lila.mon.api.challenge.bulk.scheduleNb(me.id).increment(nbGames)
              idGenerator
                .games(nbGames)
                .map(_.toList.zip(pairs))
                .map:
                  _.map:
                    case (id, (w, b)) => ScheduledGame(id, w, b)
                .dmap: games =>
                  ScheduledBulk(
                    id = ThreadLocalRandom.nextString(8),
                    by = me.id,
                    games = games,
                    variant = data.variant,
                    clock = data.clockOrDays,
                    moveTimeLimit = data.moveTimeLimit,
                    rated = data.rated,
                    pairAt = data.pairAt | nowInstant,
                    startClocksAt = data.startClocksAt,
                    message = data.message,
                    rules = data.rules,
                    scheduledAt = nowInstant,
                    fen = data.fen.filterNot(_.value == lila.xiangqi.Xiangqi.startFen)
                  )

object ChallengeBulkSetup:

  // The bulk API identifies a custom board by its FEN and otherwise starts standard Xiangqi.
  private def boardVariant(fen: Option[Fen.Full]): Option[GameVariant] =
    fen.fold(Option(GameVariant.Xiangqi))(f => Xiangqi.Fen.board(f.value).map(_.variant))

  val maxGames = 500
  private[challenge] val tenMinuteCredits = 1500

  private[challenge] enum Rate(val costPerGame: Int):
    case Standard extends Rate(3)
    case Elevated extends Rate(1)
    def maxGamesPerTenMinutes = tenMinuteCredits / costPerGame

  val maxBulks = 20

  case class BadToken(token: Bearer, error: OAuthServer.AuthError)

  case class ScheduledGame(id: GameId, white: UserId, black: UserId):
    def userIds = ByColor(white, black)

  type ID = String
  import reactivemongo.api.bson.Macros.Annotations.Key
  case class ScheduledBulk(
      @Key("_id") id: ID,
      by: UserId,
      games: List[ScheduledGame],
      variant: Variant,
      clock: Either[Clock.Config, Days],
      moveTimeLimit: Option[MoveTimeLimit] = None,
      rated: Rated,
      pairAt: Instant,
      startClocksAt: Option[Instant],
      scheduledAt: Instant,
      message: Option[Template],
      rules: Set[GameRule] = Set.empty,
      pairedAt: Option[Instant] = None,
      fen: Option[Fen.Full] = None
  ):
    def initialGame = boardVariant(fen)
      .toRight("Invalid bulk starting position")
      .flatMap: board =>
        board.initialGame(fen.map(_.value), board.defaultRuleset)

    def userSet = Set(games.flatMap(g => List(g.white, g.black)))
    def collidesWith(other: ScheduledBulk) = {
      pairAt == other.pairAt || startClocksAt.exists(other.startClocksAt.contains)
    } && userSet.exists(other.userSet.contains)
    def nonEmptyRules = rules.nonEmpty.option(rules)
    def perfType = lila.rating.PerfType(variant, chess.Speed(clock.left.toOption))

  enum ScheduleError:
    case BadTokens(tokens: List[BadToken])
    case DuplicateUsers(users: List[UserId])
    case RateLimited(maxGames: Int)

  case class BulkFormData(
      tokens: String,
      variant: Variant,
      clock: Option[Clock.Config],
      moveTimeLimit: Option[MoveTimeLimit],
      days: Option[Days],
      rated: Rated,
      pairAt: Option[Instant],
      startClocksAt: Option[Instant],
      message: Option[Template],
      rules: Set[GameRule],
      fen: Option[Fen.Full] = None,
      requestedVariant: Option[String] = None,
      requestedRules: Option[String] = None
  ):
    def clockOrDays = clock.toLeft(days | Days(3))

    def allowMultiplePairingsPerUser = clock.isEmpty

    def validSetup = boardVariant(fen).exists: board =>
      board.validDuelPosition(variant.fromPosition, fen.map(_.value)) &&
        requestedVariant.forall(_ == board.key) && requestedRules.forall(_ == board.defaultRuleset.key)

    def autoVariant =
      if variant.standard && fen.exists(_.value != lila.xiangqi.Xiangqi.startFen)
      then copy(variant = FromPosition, rated = Rated.No)
      else this

  def toJson(bulk: ScheduledBulk) =
    import bulk.*
    import lila.common.Json.given
    import lila.game.JsonView.given
    Json
      .obj(
        "id" -> id,
        "games" -> games.map: g =>
          Json.obj(
            "id" -> g.id,
            "white" -> g.white,
            "black" -> g.black
          ),
        "variant" -> variant.key,
        "rated" -> rated,
        "pairAt" -> pairAt,
        "startClocksAt" -> startClocksAt,
        "scheduledAt" -> scheduledAt,
        "pairedAt" -> pairedAt
      )
      .add("clock" -> bulk.clock.left.toOption.map: c =>
        Json.obj(
          "limit" -> c.limitSeconds,
          "increment" -> c.incrementSeconds
        ))
      .add("correspondence" -> bulk.clock.toOption.map: days =>
        Json.obj("daysPerTurn" -> days))
      .add("moveTime" -> moveTimeLimit.map: limit =>
        Json
          .obj("seconds" -> limit.seconds)
          .add("first" -> limit.first.map: first =>
            Json.obj("moves" -> first.moves, "seconds" -> first.seconds)))
      .add("message" -> message.map(_.value))
      .add("rules" -> nonEmptyRules)
      .add("fen" -> fen)

  private[challenge] def extractTokenPairs(str: String): List[PairOf[Bearer]] =
    str
      .split(',')
      .view
      .map(_.split(":"))
      .collect:
        case Array(w, b) =>
          w.trim -> b.trim
      .collect:
        case (w, b) if w.nonEmpty && b.nonEmpty => (Bearer(w), Bearer(b))
      .toList
