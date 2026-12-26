package lila.threeKingdoms

import lila.core.notify.{ NotificationContent, PrefEvent }
import lila.db.dsl.{ *, given }

private[threeKingdoms] trait ChallengePlayers:
  def allowed(c: KingdomChallenge): Fu[Boolean]
  def notifyPlayers(c: KingdomChallenge): Funit
  def markRead(user: UserId, id: GameId): Funit

private[threeKingdoms] object ChallengePlayers:
  def apply(
      users: lila.user.UserApi,
      granter: lila.challenge.ChallengeGranter,
      relations: lila.core.relation.RelationApi,
      notifyApi: lila.notify.NotifyApi
  )(using Executor): ChallengePlayers = new ChallengePlayers:
    def markRead(user: UserId, id: GameId): Funit =
      notifyApi.markRead(user, $doc("content.type" -> "threeKingdomsChallenge", "content.gameId" -> id))

    def allowed(c: KingdomChallenge): Fu[Boolean] =
      users
        .enabledByIds(c.users.toList)
        .flatMap: accounts =>
          if accounts.size != c.users.size || accounts.exists(_.isBot) then fuFalse
          else
            given Option[Me] = accounts.find(_.id == c.creator).map(Me(_))
            for
              grants <- accounts
                .filterNot(a => c.openSeek.contains(true) || a.id == c.creator)
                .traverse(granter.mayChallenge)
              pairs <- c.users
                .combinations(2)
                .filter(_.size == 2)
                .toList
                .traverse(pair => relations.fetchRelations(pair(0), pair(1)))
            yield grants.forall(identity) && pairs.forall(r =>
              !List(r.in, r.out).flatten.contains(lila.core.relation.Relation.Block)
            )

    def notifyPlayers(c: KingdomChallenge): Funit =
      val started = c.status == "started"
      val targets = if started then c.users else c.users.filterNot(_ == c.creator)
      targets.traverse_(target =>
        notifyApi.notifyOneForEvent(
          target,
          NotificationContent.ThreeKingdomsChallenge(c.creator, c.id, started),
          PrefEvent.challenge
        )
      )
