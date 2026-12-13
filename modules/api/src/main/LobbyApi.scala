package lila.api

import play.api.libs.json.{ JsObject, Json }

import lila.common.Json.given
import lila.core.perf.UserWithPerfs
import lila.lobby.LobbySocket
import lila.mon.extensions.*

final class LobbyApi(
    lightUserApi: lila.user.LightUserApi,
    gameProxyRepo: lila.round.GameProxyRepo,
    gameJson: lila.game.JsonView,
    kingdomsRepo: lila.threeKingdoms.GameRepo,
    kingdomsJson: lila.threeKingdoms.JsonView,
    lobbySocket: LobbySocket
)(using Executor):

  def get(complete: Boolean)(using me: Option[UserWithPerfs]): Fu[(JsObject, List[Pov])] =
    playing(me.map(_.user.id), complete).map: (games, povs) =>
      val counters = lobbySocket.counters
      (games ++ Json
        .obj(
          "counters" -> Json.obj("members" -> counters.members, "rounds" -> counters.rounds),
          "poolCounts" -> counters.poolCounts
        )
        .add("me", me.map(u => Json.obj("username" -> u.username).add("isBot" -> u.isBot)))) -> povs

  def allPlaying(user: UserId): Fu[JsObject] = playing(Some(user), complete = true).map(_._1)

  private def playing(user: Option[UserId], complete: Boolean): Fu[(JsObject, List[Pov])] =
    for
      urgent <- user
        .traverse(id => if complete then gameProxyRepo.allActiveGames(id) else gameProxyRepo.urgentGames(id))
        .mon(lila.mon.lobby.segment("urgentGames"))
      kingdoms <- user.so(id =>
        if complete then kingdomsRepo.allActiveFor(id) else kingdomsRepo.activeFor(id)
      )
      povs = urgent.so(_.value)
      displayed = if complete then povs else povs.take(9)
      _ <- lightUserApi.preloadMany(displayed.flatMap(_.opponent.userId))
    yield Json
      .obj(
        "nowPlaying" -> displayed.map(nowPlaying),
        "kingdomsPlaying" -> user.toList.flatMap(id => kingdoms.map(kingdomsJson.preview(_, id))),
        "nbNowPlaying" -> (povs.size + kingdoms.size),
        "nbMyTurn" -> (povs.count(_.isMyTurn) + kingdoms.count(g =>
          user.flatMap(g.playerOf).contains(g.position.turn)
        ))
      ) -> displayed

  def nowPlaying(pov: Pov): JsObject = gameJson.ownerPreview(pov)(using lightUserApi.sync)
