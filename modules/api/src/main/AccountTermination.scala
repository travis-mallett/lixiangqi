package lila.api

import lila.common.Bus
import lila.core.perm.Granter
import lila.user.UserDelete
import lila.db.dsl.{ *, given }

/* There are 2 flavours of account termination.
|                           | disable                          | delete                |
|---------------------------|----------------------------------|-----------------------|
| how                       | from settings menu               | from /account/delete  |
| reopen                    | available to user                | strictly impossible   |
| games                     | intact                           | intact                |
| username                  | intact, no reuse                 | ID reserved, no reuse |
| email                     | kept for reopening               | deleted               |
| profile data              | hidden                           | deleted               |
| sessions and oauth tokens | closed                           | deleted               |
| patron subscription       | canceled                         | canceled              |
| blog posts                | unlisted                         | deleted               |
| public studies            | unlisted                         | anonymized            |
| private studies           | hidden                           | deleted               |
| activity                  | hidden                           | deleted               |
| coach/streamer profiles   | hidden                           | deleted               |
| tournaments joined        | unlisted                         | anonymized            |
| tournaments created       | hidden                           | anonymized            |
| forum posts               | intact                           | deleted               |
| teams/classes joined      | quit                             | quit                  |
| team/classes created      | intact *                         | intact *              |
| classes created           | intact *                         | intact *              |
| puzzle history            | hidden                           | deleted               |
| follows and blocks        | deleted                          | deleted               |

 * classes and teams have a life of their own. Close them manually if you want to, before deleting your account.
 */
final class AccountTermination(
    trafficErasure: lila.traffic.TrafficErasure,
    userRepo: lila.user.UserRepo,
    playbanApi: lila.playban.PlaybanApi,
    relationApi: lila.relation.RelationApi,
    rankingApi: lila.user.RankingApi,
    teamApi: lila.team.TeamApi,
    challengeApi: lila.challenge.ChallengeApi,
    kingdomsApi: lila.threeKingdoms.GameApi,
    kingdomsChallenges: lila.threeKingdoms.ChallengeApi,
    kingdomsRepo: lila.threeKingdoms.GameRepo,
    tournamentApi: lila.tournament.TournamentApi,
    swissApi: lila.swiss.SwissApi,
    planApi: lila.plan.PlanApi,
    seekApi: lila.lobby.SeekApi,
    securityStore: lila.security.SessionStore,
    pushEnv: lila.push.Env,
    streamerApi: lila.streamer.StreamerApi,
    reportApi: lila.report.ReportApi,
    modApi: lila.mod.ModApi,
    modLogApi: lila.mod.ModlogApi,
    appealApi: lila.appeal.AppealApi,
    ublogApi: lila.ublog.UblogApi,
    activityWrite: lila.activity.ActivityWriteApi,
    email: lila.mailer.AutomaticEmail,
    tokenApi: lila.oauth.AccessTokenApi,
    roundApi: lila.core.round.RoundApi,
    gameRepo: lila.game.GameRepo,
    notes: lila.user.NoteApi,
    messages: lila.msg.MsgApi,
    attachments: lila.memo.Attachments,
    titles: lila.title.TitleApi,
    classrooms: lila.clas.ClasApi,
    chatApi: lila.chat.ChatApi
)(using Executor, Scheduler, org.apache.pekko.stream.Materializer):

  def disable(u: User, forever: Boolean)(using me: Me): Funit = for
    _ <- isEssential(u.id).so:
      fufail[Unit](s"Cannot disable essential account ${u.username}")
    playbanned <- playbanApi.hasCurrentPlayban(u.id)
    selfClose = me.is(u)
    teacherClose = !selfClose && !Granter(_.CloseAccount) && Granter(_.Teacher)
    modClose = !selfClose && Granter(_.CloseAccount)
    tos = u.marks.dirty || modClose || playbanned
    _ <- userRepo.disable(u, keepEmail = tos, forever = forever)
    _ <- tokenApi.revokeAllByUser(u.id)
    _ <- securityStore.closeAllSessionsOf(u.id)
    _ <- roundApi.resignAllGamesOf(u.id)
    _ <- kingdomsChallenges.removeByUser(u.id)
    _ <- kingdomsApi.resignAll(u.id)
    followedIds <- relationApi.accountTermination(u)
    _ <- rankingApi.remove(u.id)
    teamIds <- teamApi.quitAllOnAccountClosure(u.id)
    _ <- tos.so(teamApi.deleteNewlyCreatedBy(u.id))
    _ <- challengeApi.removeByUserId(u.id)
    _ <- tournamentApi.withdrawAll(u)
    _ <- swissApi.withdrawAll(u, teamIds)
    _ <- planApi.cancelIfAny(u).recoverDefault
    _ <- seekApi.removeByUser(u)
    _ <- pushEnv.browserSub.unsubscribeByUser(u)
    _ <- pushEnv.unregisterDevices(u)
    _ <- streamerApi.demote(u.id)
    reports <- reportApi.processAndGetBySuspect(lila.report.Suspect(u))
    _ <-
      if selfClose then modLogApi.selfCloseAccount(u.id, forever, reports)
      else if teacherClose then modLogApi.teacherCloseAccount(u.id)
      else modLogApi.closeAccount(u.id)
    _ <- appealApi.onAccountClose(u)
    _ <- ublogApi.onAccountClose(u)
    _ <- (u.marks.troll || u.marks.alt).so(activityWrite.unfollowAll(u, followedIds))
  yield Bus.pub(lila.core.security.CloseAccount(u.id))

  def scheduleDelete(u: User, gdpr: Boolean = false)(using Me): Funit = for
    _ <- disable(u, forever = false)
    _ <- email.delete(u)
    _ <- userRepo.delete.schedule(u.id, UserDelete(nowInstant, gdpr = gdpr))
  yield ()

  private[api] def garbageCollect(userId: UserId) =
    modApi.garbageCollect(userId) >> lichessDisable(userId)

  private[api] def lichessDisable(userId: UserId) =
    userRepo.lichessAnd(userId).flatMapz { (lichess, user) =>
      disable(user, forever = false)(using Me(lichess))
    }

  lila.common.LilaScheduler.variableDelay(
    "accountTermination.delete",
    delay = prev => _.Delay(if prev.isDefined then 1.second else 10.seconds),
    timeout = _.AtMost(1.minute),
    initialDelay = _.Delay(111.seconds)
  ):
    userRepo.delete.claimNextScheduled
      .flatMapz: (user, request) =>
        doDeleteNow(lila.core.user.UserDelete(user, request.gdpr)).inject(user.some)
      .andThen:
        case scala.util.Failure(e) =>
          lila.log.system.error(
            s"Account deletion failed (${e.getClass.getSimpleName}). Check pending requests."
          )

  private def doDeleteNow(del: lila.core.user.UserDelete): Funit = for
    u = del.user
    _ <- isEssential(u.id).so:
      fufail[Unit](s"Cannot delete essential account ${u.username}")
    _ = lila.log.system.info(s"Deleting account, retain moderation data=${del.retainForModeration}")
    _ <- trafficErasure.request(u.id)
    _ <- messages.onUserDelete(del)
    _ <- attachments.onUserDelete(del)
    _ <- titles.onUserDelete(del)
    _ <- classrooms.onUserDelete(del)
    _ <- notes.onUserDelete(del)
    _ <- activityWrite.deleteAll(u)
    _ <- deleteAllGameChats(u)
    _ <- kingdomsRepo
      .exportUser(u.id)
      .mapConcat(g => List(ChatId(s"3k:${g.id.value}:p"), ChatId(s"3k:${g.id.value}:w")))
      .grouped(100)
      .mapAsync(1)(ids => chatApi.userChat.removeMessagesIn(ids, u.id))
      .run()
    _ <- streamerApi.repo.delete(u)
    swissIds <- gameRepo.swissIdsOf(u.id)
    _ <- swissIds.nonEmpty.so(swissApi.onUserDelete(u.id, swissIds))
    _ <- teamApi.onUserDelete(u.id)
    _ <- ublogApi.onAccountDelete(u)
    _ <- tokenApi.revokeAllByUser(u.id)
    _ <- (!del.retainForModeration).so:
      securityStore.deleteAllSessionsOf(u.id)
    // Complete the durable request only after all the awaited work has succeeded.
    _ <-
      if del.retainForModeration then userRepo.delete.nowWithTosViolation(u) else userRepo.delete.nowFully(u)
  yield Bus.pub(del)

  def deleteAllGameChats(u: User) =
    import lila.game.Query
    import lila.core.game.Source.*
    gameRepo
      .docCursor(Query.user(u.id) ++ Query.sourceIn(List(Lobby, Pool, Friend, Api)), $id(true).some)
      .documentSource()
      .mapConcat(_.getAsOpt[GameId]("_id").toList)
      .grouped(100)
      .mapAsync(1)(ids => chatApi.userChat.removeMessagesBy(ids, u.id))
      .run()

  private val isEssential: Set[UserId] =
    Set(
      UserId.lichess,
      UserId.broadcaster,
      UserId.irwin,
      UserId.kaladin,
      UserId.explorer,
      UserId.ai,
      UserId.lichess4545,
      UserId.watcherbot
    )
