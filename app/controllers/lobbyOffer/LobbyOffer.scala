package controllers.lobbyOffer

import play.api.libs.json.*
import controllers.LilaController

import lila.app.*
import lila.core.game.Pov

final class LobbyOffer(env: Env) extends LilaController(env):
  private val kingdoms = env.threeKingdoms

  def seeks = OpenOrScoped():
    negotiateJson:
      ctx.me.fold(env.lobby.seekApi.forAnon)(me => env.lobby.seekApi.forMe(using me)).map { seeks =>
        Ok(JsArray(seeks.map(_.render))).headerCacheSeconds(10)
      }

  def seekPreview(id: String) = AuthOrScoped(_.Mobile.Play) { _ ?=> me ?=>
    env.lobby.seekApi
      .find(id)
      .flatMap:
        case Some(seek) if seek.user.id != me.userId =>
          val matching = lila.xiangqi.GameVariant
            .fromKey(seek.gameVariant)
            .toOption
            .fold(fuccess(List.empty[lila.core.game.Game])): variant =>
              env.game.gameRepo.activeCorrespondenceBetween(me.userId, seek.user.id, variant)
          matching
            .flatMap(env.round.proxyRepo.upgradeIfPresent)
            .map: games =>
              val existing = games.find(_.playable).flatMap(Pov(_, me.userId))
              Ok(Json.obj("existing" -> existing.map(env.api.lobbyApi.nowPlaying))).noCache
        case _ => fuccess(NotFound.noCache)
  }

  def kingdomPreview(id: GameId) = AuthOrScoped(_.Mobile.Play) { _ ?=> me ?=>
    kingdoms.challenges
      .byId(id)
      .flatMap:
        case Some(c)
            if c.openSeek.contains(true) && c.status == "pending" && c.expiresAt.isAfter(nowInstant) &&
              !c.config.realTime && !c.users.contains(me.userId) =>
          kingdoms.repo
            .activeCorrespondenceBetween(me.userId, c.creator)
            .map: game =>
              Ok(Json.obj("existing" -> game.map(kingdoms.json.preview(_, me.userId)))).noCache
        case _ => fuccess(NotFound.noCache)
  }

