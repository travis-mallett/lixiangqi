package lila.game

import chess.format.Fen
import chess.{ Clock, Color }
import play.api.libs.json.*

import lila.common.Json.{ *, given }
import lila.core.LightUser
import lila.core.game.{ Blurs, Game, Player, Pov, Source }
import lila.core.rank.RankTrackId.*
import lila.game.GameExt.firstMoveDeadlineMillis

final class JsonView(rematches: Rematches):

  import JsonView.given

  def immutable(game: Game, initialFen: Option[Fen.Full]) =
    Json
      .obj(
        "id" -> game.id,
        "ruleset" -> game.xiangqi.ruleset.key,
        "variant" -> JsonView.variant(game),
        "speed" -> game.speed.key,
        "perf" -> game.nativeVariant.key,
        "ranked" -> game.ranked,
        "source" -> game.source,
        "createdAt" -> game.createdAt
      )
      .add("moveTime" -> game.moveTimeLimit)
      .add("rankTrack" -> game.rankTrack.map(_.value))
      .add("startedAtTurn" -> game.startedAtPly.some.filter(_ > 0))
      .add("initialFen" -> initialFen)
      .add("tournamentId" -> game.tournamentId)
      .add("swissId" -> game.swissId)
      .add("rules" -> game.metadata.nonEmptyRules)

  def base(game: Game, initialFen: Option[Fen.Full]) =
    import lila.xiangqi.XiangqiJson.given
    immutable(game, initialFen) ++ Json
      .obj(
        "fen" -> game.position.fen,
        "variation" -> game.position.variation,
        "termination" -> game.position.termination,
        "turns" -> game.ply,
        "status" -> game.status,
        "captures" -> game.visibleCaptures
      )
      .add("winner" -> game.winnerColor)
      .add("abortedBy" -> game.abortedBy)
      .add("rematch" -> rematches.getAcceptedId(game.id))
      .add("drawOffers" -> (!game.drawOffers.isEmpty).option(game.drawOffers.normalizedPlies))

  // adds fields that should be computed by the client instead
  def baseWithPosition(game: Game, initialFen: Option[Fen.Full]) =
    base(game, initialFen) ++ Json
      .obj("player" -> game.turnColor)
      .add("check" -> game.position.check)
      .add("lastMove" -> game.lastMoveKeys)

  def apiAiNewGame(pov: Pov, initialFen: Option[Fen.Full]): JsObject =
    baseWithPosition(pov.game, initialFen) ++ Json.obj("fullId" -> pov.fullId)

  def ownerPreview(pov: Pov)(using LightUser.GetterSync) =
    Json
      .obj(
        "fullId" -> pov.fullId,
        "gameId" -> pov.gameId,
        "fen" -> maybeFen(pov),
        "color" -> pov.color,
        "lastMove" -> (pov.game.lastMoveKeys | ""),
        "source" -> pov.game.source,
        "status" -> pov.game.status,
        "variant" -> JsonView.variant(pov.game),
        "speed" -> pov.game.speed.key,
        "perf" -> pov.game.nativeVariant.key,
        "ranked" -> pov.game.ranked,
        "hasMoved" -> pov.hasMoved,
        "opponent" -> Json
          .obj(
            "id" -> pov.opponent.userId,
            "username" -> lila.game.Namer
              .playerTextBlocking(!pov, withRating = false)
          )
          .add("rank" -> pov.opponent.rank.flatMap(_.publicCode).map(_.value))
          .add("ai" -> pov.opponent.aiLevel),
        "isMyTurn" -> pov.isMyTurn,
        "drawOffer" -> pov.opponent.isOfferingDraw,
        "takebackOffer" -> pov.opponent.isProposingTakeback
      )
      .add("clock" -> pov.game.clockConfig.map(JsonView.clockConfigMillis))
      .add("janggiSetup" -> pov.game.janggiSetupColor)
      .add("secondsLeft" -> pov.remainingSeconds)
      .add("tournamentId" -> pov.game.tournamentId)
      .add("swissId" -> pov.game.swissId)
      .add("winner" -> pov.game.winnerColor)
      .add("rank" -> pov.player.rank.flatMap(_.publicCode).map(_.value))

  def maybeFen(pov: Pov): Fen.Full =
    Fen.Full(if pov.player.blindfold then "9/9/9/9/9/9/9/9/9/9 w - - 0 1" else pov.game.position.fen)

  def player(p: Player, user: Option[LightUser]) =
    Json
      .obj()
      .add("user", user)
      .add("rank", p.rank.flatMap(_.publicCode).map(_.value))
      .add("name", p.name)
      .add("aiLevel" -> p.aiLevel)
      .add("blindfold" -> p.blindfold)

object JsonView:

  def clockConfigMillis(clock: Clock.Config): JsObject =
    Json.obj("initial" -> clock.limit.millis, "increment" -> clock.increment.millis)

  def variant(game: Game): JsObject =
    if game.nativeVariant != lila.xiangqi.GameVariant.Xiangqi then
      Json.obj(
        "key" -> game.nativeVariant.key,
        "name" -> game.nativeVariant.name,
        "short" -> game.nativeVariant.name
      )
    else Json.toJsObject(game.variant)

  def expiration(game: Game) =
    game.firstMoveDeadlineMillis.map: deadline =>
      Json.obj(
        "idleMillis" -> (nowMillis - game.movedAt.toMillis),
        "millisToMove" -> (deadline - game.movedAt.toMillis)
      )

  given OWrites[chess.Status] = OWrites: s =>
    Json.obj(
      "id" -> s.id,
      "name" -> s.name
    )

  given OWrites[lila.core.game.MoveTimeLimit] = OWrites: limit =>
    Json
      .obj("seconds" -> limit.seconds)
      .add("first" -> limit.first.map: first =>
        Json.obj("moves" -> first.moves, "seconds" -> first.seconds))

  given OWrites[Crosstable.Result] = Json.writes

  given OWrites[Crosstable.Users] = OWrites: users =>
    JsObject(users.toList.map: u =>
      u.id.value -> JsNumber(u.score / 10d))

  given OWrites[Crosstable] = OWrites: c =>
    Json.obj(
      "users" -> c.users,
      "nbGames" -> c.nbGames
      // "results" -> c.results
    )

  given OWrites[Crosstable.Matchup] = OWrites: m =>
    Json.obj(
      "users" -> m.users,
      "nbGames" -> m.users.nbGames
    )

  given OWrites[Crosstable.WithMatchup] = OWrites: c =>
    Json.toJsObject(c.crosstable).add("matchup" -> c.matchup)

  given OWrites[Blurs] = OWrites: blurs =>
    import lila.game.Blurs.binaryString
    Json.obj(
      "nb" -> blurs.nb,
      "bits" -> blurs.binaryString
    )

  given OWrites[chess.variant.Variant] = OWrites: v =>
    Json.obj(
      "key" -> v.key,
      "name" -> v.name,
      "short" -> v.shortName
    )

  given OWrites[Clock] = OWrites: c =>
    Json.obj(
      "running" -> c.isRunning,
      "initial" -> c.limitSeconds,
      "increment" -> c.incrementSeconds,
      "white" -> c.remainingTime(Color.White).toSeconds,
      "black" -> c.remainingTime(Color.Black).toSeconds,
      "emerg" -> c.config.emergSeconds
    )

  given Writes[Source] = writeAs(_.name)
  given Writes[lila.core.game.GameRule] = writeAs(_.toString)
