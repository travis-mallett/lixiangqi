package lila.lobby

import chess.variant.Variant
import chess.Clock
import play.api.libs.json.*
import scalalib.ThreadLocalRandom

import lila.core.perf.UserWithPerfs
import lila.core.socket.Sri
import lila.core.game.MoveTimeLimit
import lila.core.rank.RankCode.*

// Realtime Xiangqi, kept in memory while advertised in the lobby.
case class Hook(
    id: String,
    sri: Sri, // owner socket sri
    sid: Option[String], // owner cookie (used to prevent multiple hooks)
    variant: Variant.Id,
    clock: Clock.Config,
    moveTimeLimit: Option[MoveTimeLimit],
    color: TriColor,
    user: Option[LobbyUser],
    createdAt: Instant,
    boardApi: Boolean,
    traffic: Option[lila.core.traffic.TrafficSearch] = None,
    gameVariant: lila.xiangqi.GameVariant = lila.xiangqi.GameVariant.Xiangqi,
    rankTrack: Option[lila.core.rank.RankTrackId] = None,
    requestId: Option[String] = None
):

  val realVariant = Variant.orDefault(variant)

  val isAuth = user.nonEmpty

  def compatibleWith(h: Hook) =
    isAuth == h.isAuth &&
      variant == h.variant &&
      gameVariant == h.gameVariant &&
      rankTrack == h.rankTrack &&
      clock == h.clock &&
      moveTimeLimit == h.moveTimeLimit &&
      color.compatibleWith(h.color) &&
      (userId.isEmpty || userId != h.userId)

  def userId = user.map(_.id)
  def username = user.fold(UserName.anonymous)(_.username)
  def lame = user.so(_.lame)

  private[lobby] def canMatchRank(other: LobbyUser): Boolean = rankTrack.forall: track =>
    !other.bot && !other.lame && user.exists: owner =>
      val a = owner.rankFor(Some(track))
      val b = other.rankFor(Some(track))
      !owner.bot && !owner.lame && a.track == track && b.track == track &&
      a.policyVersion == b.policyVersion && a.catalogVersion == b.catalogVersion &&
      (a.matchingGroup - b.matchingGroup).abs <= 1

  def trafficEvent(kind: String, outcome: String, game: Option[GameId] = None): Unit = traffic.foreach:
    search =>
      val event =
        search.event(kind, userId, lila.core.pool.PoolConfigId.from(clock, moveTimeLimit).value, outcome)
      lila.common.Bus.pub(event.copy(dimensions = event.dimensions ++ game.map(id => "game" -> id.value)))

  import lila.common.Json.given
  // Older mobile clients require a string. Only the owner receives their own
  // connection id and request id, including in the initial hook snapshot.
  def render: JsObject = json(mine = false)
  private[lobby] def ownedBy(connection: Sri, account: Option[UserId]): Boolean =
    sri == connection && userId == account

  private[lobby] def renderFor(member: LobbySocket.Member): JsObject =
    json(ownedBy(member.sri, member.userId))

  private def json(mine: Boolean): JsObject = Json
    .obj(
      "id" -> id,
      "sri" -> (if mine then sri.value else ""),
      "clock" -> clock.show,
      "perf" -> gameVariant.key,
      "t" -> clock.estimateTotalSeconds,
      "i" -> (if clock.incrementSeconds > 0 then 1 else 0)
    )
    .add("rankTrack" -> rankTrack.map(_.value))
    .add("requestId" -> requestId.filter(_ => mine))
    .add("u" -> user.map(_.username))
    .add(
      "rank" -> user
        .filter(_ => lila.xiangqi.VariantPolicy.hasRanks(gameVariant))
        .flatMap(_.rankFor(Some(lila.core.rank.RankTrackId.of(gameVariant))).publicCode)
        .map(_.value)
    )
    .add("variant" -> (if gameVariant != lila.xiangqi.GameVariant.Xiangqi then Some(gameVariant.key)
                       else realVariant.exotic.option(realVariant.key.value)))
    .add("moveTime" -> moveTimeLimit.map: limit =>
      Json
        .obj("seconds" -> limit.seconds)
        .add("first" -> limit.first.map: first =>
          Json.obj("moves" -> first.moves, "seconds" -> first.seconds)))

object Hook:

  val idSize = 8

  def make(
      sri: Sri,
      variant: chess.variant.Variant,
      clock: Clock.Config,
      moveTimeLimit: Option[MoveTimeLimit],
      color: TriColor,
      user: Option[UserWithPerfs],
      sid: Option[String],
      blocking: lila.core.pool.Blocking,
      boardApi: Boolean = false,
      gameVariant: lila.xiangqi.GameVariant = lila.xiangqi.GameVariant.Xiangqi
  ): Hook =
    new Hook(
      id = ThreadLocalRandom.nextString(idSize),
      sri = sri,
      variant = variant.id,
      clock = clock,
      moveTimeLimit = moveTimeLimit,
      color = color,
      user = user.map(LobbyUser.make(_, blocking)),
      sid = sid,
      createdAt = nowInstant,
      boardApi = boardApi,
      gameVariant = gameVariant
    )
