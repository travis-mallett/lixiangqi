package lila.app
package mashup

import play.api.libs.json.*

import lila.core.game.Game
import lila.core.perf.UserWithPerfs
import lila.core.user.LightRank
import lila.core.user.{ FlagCode, LightUserApi, UserApi }
import lila.playban.TempBan
import lila.user.Me
import lila.mon.extensions.*

final class Preload(
    tv: lila.tv.Tv,
    threeKingdomsTv: lila.tv.ThreeKingdomsTv,
    ublogApi: lila.ublog.UblogApi,
    gameRepo: lila.game.GameRepo,
    perfsRepo: lila.user.UserPerfsRepo,
    lobbyApi: lila.api.LobbyApi,
    playbanApi: lila.playban.PlaybanApi,
    lightUserApi: LightUserApi,
    userApi: UserApi,
    userCached: lila.user.Cached,
    xiangqiRankingApi: lila.user.XiangqiRankingApi,
    gameCached: lila.game.Cached,
    threeKingdomsCached: lila.threeKingdoms.Cached,
    roundProxy: lila.round.GameProxyRepo,
    getLastUpdates: lila.feed.Feed.GetLastUpdates,
    tournamentFeaturing: lila.tournament.TournamentFeaturing,
    unreadCount: lila.msg.MsgUnreadCount,
    notifyApi: lila.notify.NotifyApi
)(using Executor):

  import Preload.*

  def apply()(using ctx: Context): Fu[Homepage] = for
    nbNotifications <- ctx.me.so(notifyApi.unreadCount(_))
    withPerfs <- ctx.user.traverse(perfsRepo.withPerfs)
    given Option[UserWithPerfs] = withPerfs
    ((data, povs), ((gameStats, threeStats), nbRegistered)) <- lobbyApi
      .get(complete = true)
      .mon(lila.mon.lobby.segment("lobbyApi"))
      .zip(gameCached.homepageStats.zip(threeKingdomsCached.homepageStats).zip(userCached.nbRegistered))
    dataWithStats = data + (
      "stats" -> Json.obj(
        "gamesPlayedToday" -> (gameStats.gamesPlayedToday + threeStats.gamesPlayedToday),
        "registeredUsers" -> nbRegistered,
        "gamesPlayedAllTime" -> (gameStats.gamesPlayedAllTime + threeStats.gamesPlayedAllTime)
      )
    )
    featured <- homepageTvGame(lila.tv.Tv.Channel.Xiangqi, lila.xiangqi.GameVariant.Xiangqi)
      .mon(lila.mon.lobby.segment("tvBestGame"))
    variantTv <- randomVariantTv
    variantTvGame <- variantTv match
      case lila.xiangqi.GameVariant.ThreeKingdoms =>
        threeKingdomsTv.homepageGame(Preload.MinHomepageTvPlies).map(_.map(VariantTvGame.ThreeKingdoms.apply))
      case _ =>
        lila.tv.Tv.Channel.byKey
          .get(variantTv.key)
          .flatTraverse(homepageTvGame(_, variantTv))
          .map(_.map(VariantTvGame.Standard.apply))
    blogPosts <- ublogApi.myCarousel
    upcomingTournament <- tournamentFeaturing.homepage.nextUpcoming
      .mon(lila.mon.lobby.segment("upcomingTournament"))
    playban <- ctx.userId.so(playbanApi.currentBan).mon(lila.mon.lobby.segment("playban"))
    lichessMsg <- ctx.userId.ifTrue(nbNotifications > 0).so(unreadCount.hasLichessMsg)
    leaderboard <- userCached.top10Ranks.get({}).mon(lila.mon.lobby.segment("leaderboard"))
    personal <- ctx.user.traverse(xiangqiRankingApi.personal(_, leaderboard))
    leaderboardUsers <- userApi.byIds(leaderboard.map(_.user.id))
    leaderboardFlags = leaderboardUsers
      .flatMap: user =>
        user.profile.flatMap(_.flag).map(user.id -> _)
      .toMap
      ++ ctx.user.toList.flatMap(u => u.profile.flatMap(_.flag).map(u.id -> _)).toMap
    (currentGame, _) <- ctx.me
      .soUse(currentGameMyTurn(povs, lightUserApi.sync))
      .mon(lila.mon.lobby.segment("currentGame"))
      .zip(lightUserApi.preloadMany(leaderboard.map(_.user.id)))
  yield Homepage(
    dataWithStats,
    featured,
    variantTv,
    variantTvGame,
    blogPosts,
    upcomingTournament,
    getLastUpdates(),
    playban,
    currentGame,
    leaderboard,
    leaderboardFlags,
    personal,
    hasUnreadLichessMessage = lichessMsg
  )

  private def homepageTvGame(
      channel: lila.tv.Tv.Channel,
      variant: lila.xiangqi.GameVariant
  ): Fu[Option[Game]] =
    tv.getRecentGames(channel)
      .flatMap: recent =>
        val eligibleLive =
          recent.find(g =>
            g.isBeingPlayed && channel.isFresh(g) && g.xiangqi.moves.size >= Preload.MinHomepageTvPlies
          )
        eligibleLive match
          case some @ Some(_) => fuccess(some)
          case None =>
            val eligibleRecent =
              recent.find(g => g.finished && g.xiangqi.moves.size >= Preload.MinHomepageTvPlies)
            gameRepo
              .recentFinishedVariantGame(variant, Preload.MinHomepageTvPlies)
              .map: finished =>
                List(eligibleRecent, finished).flatten.maxByOption(_.movedAt)

  private def randomVariantTv: Fu[lila.xiangqi.GameVariant] =
    val variants = lila.tv.Tv.Channel.homepageVariants
    fuccess(variants(scala.util.Random.nextInt(variants.size)))

  def currentGameMyTurn(using me: Me): Fu[Option[CurrentGame]] =
    gameRepo
      .playingRealtimeNoAi(me)
      .flatMap:
        _.map { roundProxy.pov(_, me) }.parallel.dmap(_.flatten)
      .flatMap:
        currentGameMyTurn(_, lightUserApi.sync)

  private def currentGameMyTurn(povs: List[Pov], lightUser: lila.core.LightUser.GetterSync)(using
      me: Me
  ): Fu[Option[CurrentGame]] =
    ~povs.collectFirst:
      case p1 if p1.game.nonAi && p1.game.hasClock && p1.isMyTurn =>
        roundProxy.pov(p1.gameId, me).dmap(_ | p1).map { pov =>
          val opponent = lila.game.Namer.playerTextBlocking(!pov)(using lightUser)
          CurrentGame(pov = pov, opponent = opponent).some
        }

object Preload:

  val MinHomepageTvPlies = lila.tv.Tv.MinHomepagePlies

  enum VariantTvGame:
    case Standard(game: Game)
    case ThreeKingdoms(game: lila.threeKingdoms.KingdomGame)

  case class Homepage(
      data: JsObject,
      featured: Option[Game],
      variantTv: lila.xiangqi.GameVariant,
      variantTvGame: Option[VariantTvGame],
      blogPosts: List[lila.ublog.UblogPost.PreviewPost],
      upcomingTournament: Option[lila.tournament.Tournament],
      lastUpdates: List[lila.feed.Feed.Update],
      playban: Option[TempBan],
      currentGame: Option[Preload.CurrentGame],
      leaderboard: List[LightRank],
      leaderboardFlags: Map[UserId, FlagCode],
      personal: Option[lila.user.XiangqiPersonalRank],
      hasUnreadLichessMessage: Boolean
  )

  case class CurrentGame(pov: Pov, opponent: String)
