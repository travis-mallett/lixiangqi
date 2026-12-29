package lila.app
package mashup

import alleycats.Zero
import play.api.data.Form

import lila.bookmark.BookmarkApi
import lila.core.rank.RankTrackId
import lila.core.perf.UserWithPerfs
import lila.core.user.User
import lila.forum.ForumPostApi
import lila.game.Crosstable
import lila.relation.RelationApi
import lila.ublog.{ UblogApi, UblogPost }
import lila.mon.extensions.*

case class UserInfo(
    nbs: UserInfo.NbGames,
    user: UserWithPerfs,
    trophies: lila.api.UserApi.TrophiesAndAwards,
    hasSimul: Boolean,
    rankHistory: Map[RankTrackId, List[(String, Int)]],
    puzzleHistory: lila.core.history.PuzzleHistory,
    showHistory: Boolean,
    nbForumPosts: Int,
    ublog: Option[UblogPost.BlogPreview],
    nbStudies: Int,
    nbSimuls: Int,
    nbRelays: Int,
    teamIds: List[lila.team.TeamId],
    isStreamer: Boolean,
    isCoach: Boolean,
    publicPlayerId: Option[lila.core.playerDirectory.PlayerId],
    variantStats: List[lila.core.variantStats.Stats] = Nil
):
  export nbs.crosstable

object UserInfo:

  enum Angle(val key: String):
    case Activity extends Angle("activity")
    case Games(searchForm: Option[Form[?]]) extends Angle("games")
    case Other extends Angle("other")

  case class Social(
      relation: Option[lila.relation.Relation],
      notes: List[lila.user.Note],
      followable: Boolean,
      blocked: Boolean,
      messageable: Boolean
  )

  final class SocialApi(
      relationApi: RelationApi,
      noteApi: lila.user.NoteApi,
      prefApi: lila.pref.PrefApi,
      msgApi: lila.msg.MsgApi
  )(using Executor):
    def apply(u: User)(using ctx: Context): Fu[Social] =
      val blocked =
        ctx.userId.so(myId => relationApi.fetchBlocks(u.id, myId).mon(lila.mon.user.segment("blocks")))
      (
        ctx.userId.so(relationApi.fetchRelation(_, u.id).mon(lila.mon.user.segment("relation"))),
        ctx.useMe(noteApi.getForMyPermissions(u).mon(lila.mon.user.segment("notes"))),
        ctx.isAuth.so(prefApi.followable(u.id).mon(lila.mon.user.segment("followable"))),
        blocked,
        ctx.me
          .filter(me => u.isnt(me) && !u.isBot)
          .so(me => msgApi.canMessageFromProfile(me.value, u, blocked))
      ).mapN(Social.apply)

  case class NbGames(
      crosstable: Option[Crosstable.WithMatchup],
      playing: Int,
      imported: Int,
      bookmark: Int,
      kingdomsWithMe: Int = 0
  ):
    def withMe: Option[Int] = Option.when(crosstable.nonEmpty || kingdomsWithMe > 0)(
      crosstable.fold(0)(_.crosstable.nbGames) + kingdomsWithMe
    )

  object NbGames:
    given Zero[NbGames] = Zero(NbGames(none, 0, 0, 0))

  final class NbGamesApi(
      bookmarkApi: BookmarkApi,
      gameCached: lila.game.Cached,
      gameRepo: lila.game.GameRepo,
      crosstableApi: lila.game.CrosstableApi,
      kingdoms: lila.threeKingdoms.GameRepo
  )(using Executor):
    private def playing(u: User): Fu[Int] =
      gameRepo
        .countPlaying(u.id)
        .zip(kingdoms.countPlaying(u.id))
        .map(_ + _)
        .mon(lila.mon.user.segment("nbPlaying"))

    def forActivity(u: User): Fu[NbGames] =
      playing(u).map(count => NbGames(none, count, 0, 0))

    def forGames(u: User)(using me: Option[Me]): Fu[NbGames] =
      val opponent = me.filter(u.isnt(_))
      (
        opponent.traverse: viewer =>
          crosstableApi.withMatchup(viewer.userId, u.id).mon(lila.mon.user.segment("crosstable")),
        playing(u),
        gameCached.nbImportedBy(u.id).mon(lila.mon.user.segment("nbImported")),
        me.exists(u.is(_)).so(bookmarkApi.countByUser(u)).mon(lila.mon.user.segment("nbBookmarks")),
        opponent.so(m => kingdoms.countWith(u.id, m.userId))
      ).mapN(NbGames.apply)

  final class UserInfoApi(
      postApi: ForumPostApi,
      ublogApi: UblogApi,
      historyApi: lila.history.HistoryApi,
      perfsRepo: lila.user.UserPerfsRepo,
      variantStats: lila.user.VariantStatsApi,
      studyRepo: lila.study.StudyRepo,
      simulApi: lila.simul.SimulApi,
      relayApi: lila.relay.RelayApi,
      userApi: lila.api.UserApi,
      streamerApi: lila.streamer.StreamerApi,
      teamApi: lila.team.TeamApi,
      teamCache: lila.team.TeamCached,
      coachApi: lila.coach.CoachApi,
      playerIdOf: lila.core.user.PublicPlayerIdOf
  )(using Executor):
    def fetch(user: User, nbs: NbGames, restricted: Boolean, withBlog: Boolean = true)(using
        ctx: Context
    ): Fu[UserInfo] =
      val full = !restricted
      val showHistory =
        ctx.pref.showRatings && (!user.lame || ctx.is(user) || lila.core.perm.Granter.opt(_.AccountInfo))
      (
        perfsRepo
          .profilePerfs(user, showHistory)
          .flatMap(profile =>
            showHistory.so(historyApi.puzzleHistory(user, profile._1.perfs.puzzle)).map(profile -> _)
          ),
        userApi.getTrophiesAndAwards(user).mon(lila.mon.user.segment("trophies")),
        (nbs.playing > 0).so(simulApi.isSimulHost(user.id).mon(lila.mon.user.segment("simul"))),
        (!user.is(UserId.lichess) && !user.isBot).so:
          postApi.nbByUser(user.id).mon(lila.mon.user.segment("nbForumPosts"))
        ,
        (withBlog && full).so(ublogApi.userBlogPreviewFor(user, 3)),
        full.so:
          studyRepo.countByOwner(user.id).recoverDefault.mon(lila.mon.user.segment("nbStudies"))
        ,
        full.so(simulApi.countHostedByUser.get(user.id).mon(lila.mon.user.segment("nbSimuls"))),
        full.so(relayApi.countOwnedByUser.get(user.id).mon(lila.mon.user.segment("nbBroadcasts"))),
        full.so(ctx.useMe(teamApi.joinedTeamIdsOfUserAsSeenBy(user).mon(lila.mon.user.segment("teamIds")))),
        streamerApi.isActualStreamer(user).mon(lila.mon.user.segment("streamer")),
        coachApi.isListedCoach(user).mon(lila.mon.user.segment("coach")),
        playerIdOf(user.light),
        variantStats.of(user.id)
      ).mapN:
        (
            profile,
            trophies,
            simul,
            posts,
            blog,
            studies,
            simuls,
            relays,
            teams,
            streamer,
            coach,
            playerId,
            otherStats
        ) =>
          val ((withPerfs, ranks), puzzleDays) = profile
          UserInfo(
            nbs,
            withPerfs,
            trophies,
            simul,
            ranks,
            puzzleDays,
            showHistory,
            posts,
            blog,
            studies,
            simuls,
            relays,
            teams,
            streamer,
            coach,
            playerId,
            otherStats
          )

    def preloadTeams(info: UserInfo) = teamCache.lightCache.preloadMany(info.teamIds)
