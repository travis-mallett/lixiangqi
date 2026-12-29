package lila.api

import play.api.libs.json.*
import scalalib.data.Preload

import lila.common.Json.given
import lila.core.LightUser
import lila.core.config.*
import lila.core.perf.UserWithPerfs
import lila.core.user.PublicPlayerIdOf
import lila.user.Trophy
import lila.round.UrgentGames

final class UserApi(
    jsonView: lila.user.JsonView,
    relationApi: lila.relation.RelationApi,
    bookmarkApi: lila.bookmark.BookmarkApi,
    crosstableApi: lila.game.CrosstableApi,
    gameCache: lila.game.Cached,
    gameRepo: lila.game.GameRepo,
    kingdomsRepo: lila.threeKingdoms.GameRepo,
    userApi: lila.user.UserApi,
    userRepo: lila.user.UserRepo,
    prefApi: lila.pref.PrefApi,
    streamerApi: lila.streamer.StreamerApi,
    liveStreamApi: lila.streamer.LiveApi,
    gameProxyRepo: lila.round.GameProxyRepo,
    trophyApi: lila.user.TrophyApi,
    shieldApi: lila.tournament.TournamentShieldApi,
    challengeGranter: lila.challenge.ChallengeGranter,
    playbanApi: lila.playban.PlaybanApi,
    playerIdOf: PublicPlayerIdOf,
    net: NetConfig
)(using Executor):

  export userApi.withPerfs
  import UserApi.Opts

  def one(u: UserWithPerfs | LightUser, joinedAt: Option[Instant], viewer: Option[UserId]): JsObject = {
    val (light, userJson) = u match
      case u: UserWithPerfs =>
        (u.user.light, jsonView.full(u.user, u.perfs.some, withProfile = false, viewer = viewer))
      case u: LightUser => (u, Json.toJsObject(u))
    addStreaming(userJson, light.id) ++
      Json.obj("url" -> makeUrl(s"@/${light.name}")) // for app BC
  }.add("joinedTeamAt", joinedAt)

  def extended(
      username: UserStr,
      opts: Opts
  )(using Option[Me]): Fu[Option[JsObject]] =
    userApi
      .withPerfs(username)
      .flatMapz:
        extended(_, opts).dmap(some)

  def extended(
      u: User | UserWithPerfs,
      opts: Opts
  )(using as: Option[Me]): Fu[JsObject] =
    u.match
      case u: User => userApi.withPerfs(u)
      case u: UserWithPerfs => fuccess(u)
    .flatMap: u =>
        if u.enabled.no
        then fuccess(jsonView.disabled(u.light))
        else
          import opts.*
          (
            opts.urgent.orLoad(gameProxyRepo.urgentGames(u)).dmap(_.value.headOption),
            as.filter(me => u.user.isnt(me))
              .so(me =>
                crosstableApi
                  .nbGames(me.userId, u.id)
                  .zip(kingdomsRepo.countWith(me.userId, u.id))
                  .map(_ + _)
              ),
            (withRelation && as.isDefined).so(prefApi.followable(u.id)),
            as.filter(_ => withRelation).map(_.userId).so(relationApi.fetchRelation(_, u.id)),
            as.exists(u.user.is(_)).so(bookmarkApi.countByUser(u.user)),
            gameRepo.countPlaying(u.id).zip(kingdomsRepo.countPlaying(u.id)).map(_ + _),
            gameCache.nbImportedBy(u.id),
            (withTrophies && !u.lame).optionFu(getTrophiesAndAwards(u.user)),
            streamerApi.listed(u.user),
            withCanChallenge.so(challengeGranter.mayChallenge(u.user).dmap(some)),
            forWiki.optionFu(userRepo.email(u.id)),
            withPlayban.so(playbanApi.currentBan(u)),
            withPlayerId.so(playerIdOf(u.user.light))
          ).mapN:
            (
                gameOption,
                nbGamesWithMe,
                followable,
                relation,
                nbBookmarks,
                nbPlaying,
                nbImported,
                trophiesAndAwards,
                streamer,
                canChallenge,
                email,
                playban,
                playerId
            ) =>
              jsonView.full(u.user, u.perfs.some, withProfile = withProfile, viewer = as.map(_.userId)) ++ {
                Json
                  .obj(
                    "url" -> makeUrl(s"@/${u.username}"), // for app BC
                    "playing" -> gameOption.map(g => makeUrl(s"${g.gameId}/${g.color.name}")),
                    "count" -> Json.obj(
                      "all" -> u.count.game,
                      "ranked" -> u.count.ranked,
                      "draw" -> u.count.draw,
                      "loss" -> u.count.loss,
                      "win" -> u.count.win,
                      "bookmark" -> nbBookmarks,
                      "playing" -> nbPlaying,
                      "import" -> nbImported,
                      "me" -> nbGamesWithMe
                    )
                  )
                  .add("kid", u.kid)
                  .add("email", email)
                  .add("groups", forWiki.option(wikiGroups(u.user)))
                  .add("streaming", liveStreamApi.isStreaming(u.id))
                  .add("trophies", trophiesAndAwards.map(trophiesJson))
                  .add("canChallenge", canChallenge)
                  .add("playban", playban)
                  .add("playerId", playerId)
                  .add(
                    "streamer",
                    streamer.map: s =>
                      Json
                        .obj()
                        .add(
                          "twitch",
                          s.twitch.map: t =>
                            Json.obj("channel" -> t.fullUrl)
                        )
                        .add(
                          "youTube",
                          s.youtube.map: y =>
                            Json.obj("channel" -> y.fullUrl)
                        )
                  ) ++
                  (as.isDefined && withRelation).so:
                    Json.obj(
                      "followable" -> followable,
                      "following" -> relation.exists(_.isFollow),
                      "blocking" -> relation.exists(!_.isFollow)
                    )
              }.noNull

  def mobile(user: UserWithPerfs, urgent: Preload[UrgentGames], withRelation: Boolean)(using me: Option[Me]) =
    extended(
      user,
      Opts(
        withTrophies = false,
        withCanChallenge = me.exists(_.isnt(user)),
        withRelation = withRelation,
        withPlayban = me.exists(_.is(user)),
        urgent = urgent
      )
    )

  def getTrophiesAndAwards(u: User) =
    (trophyApi.findByUser(u), shieldApi.active(u)).mapN: (trophies, shields) =>
      val roleTrophies = trophyApi.roleBasedTrophies(u)
      UserApi.TrophiesAndAwards(trophies ::: roleTrophies, shields)

  private def trophiesJson(all: UserApi.TrophiesAndAwards): JsArray =
    JsArray:
      all.trophies.map { t =>
        Json
          .obj(
            "type" -> t.kind._id,
            "name" -> t.kind.name,
            "date" -> t.date
          )
          .add("icon" -> t.kind.icon)
          .add("url" -> t.anyUrl)
      }

  private def addStreaming(js: JsObject, id: UserId) =
    js.add("streaming", liveStreamApi.isStreaming(id))

  private def makeUrl(path: String): String = s"${net.baseUrl}/$path"

  private def wikiGroups(u: User): List[String] =
    val perms = lila.security.Permission.expanded(u).map(_.name).toList
    val wikiAdminGroup = "Administrators"
    if perms.contains("Admin") then wikiAdminGroup :: perms else perms

object UserApi:
  case class TrophiesAndAwards(
      trophies: List[Trophy],
      shields: List[lila.tournament.TournamentShield.Award]
  )

  case class Opts(
      withTrophies: Boolean,
      withCanChallenge: Boolean,
      withRelation: Boolean,
      withProfile: Boolean = true,
      withPlayban: Boolean = false,
      withPlayerId: Boolean = false,
      forWiki: Boolean = false,
      urgent: Preload[UrgentGames] = Preload.none
  )
