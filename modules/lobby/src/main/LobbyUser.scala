package lila.lobby

import lila.core.perf.UserWithPerfs
import lila.core.pool.Blocking
import lila.core.rank.RankSnapshot
import lila.core.rank.RankTrackId
import lila.rating.XiangqiRank

private[lobby] case class LobbyUser(
    id: UserId,
    username: UserName,
    lame: Boolean,
    bot: Boolean,
    rank: RankSnapshot,
    blocking: Blocking,
    jieqiRank: RankSnapshot = lila.rating.JieqiRank.initialSnapshot,
    miniXiangqiRank: RankSnapshot = lila.rating.MiniXiangqiRank.initialSnapshot,
    banqiRank: RankSnapshot = lila.rating.BanqiRank.initialSnapshot
):
  def rankFor(track: Option[RankTrackId]) = if track.contains(RankTrackId.jieqi) then jieqiRank
  else if track.contains(RankTrackId.minixiangqi) then miniXiangqiRank
  else if track.contains(RankTrackId.banqi) then banqiRank
  else rank

  def withRank(snapshot: RankSnapshot): LobbyUser = snapshot.track match
    case RankTrackId.jieqi => copy(jieqiRank = snapshot)
    case RankTrackId.minixiangqi => copy(miniXiangqiRank = snapshot)
    case RankTrackId.banqi => copy(banqiRank = snapshot)
    case _ => copy(rank = snapshot)

private[lobby] object LobbyUser:

  given UserIdOf[LobbyUser] = _.id

  def make(user: UserWithPerfs, blocking: Blocking) =
    LobbyUser(
      id = user.id,
      username = user.username,
      lame = user.lame,
      bot = user.isBot,
      rank = XiangqiRank.snapshot(user.perfs.rank(RankTrackId.xiangqi).getOrElse(XiangqiRank.initial)),
      blocking = blocking,
      jieqiRank = lila.rating.JieqiRank.snapshot(
        user.perfs.rank(RankTrackId.jieqi).getOrElse(lila.rating.JieqiRank.initial)
      ),
      miniXiangqiRank = lila.rating.MiniXiangqiRank.snapshot(
        user.perfs.rank(RankTrackId.minixiangqi).getOrElse(lila.rating.MiniXiangqiRank.initial)
      ),
      banqiRank = lila.rating.BanqiRank
        .snapshot(user.perfs.rank(RankTrackId.banqi).getOrElse(lila.rating.BanqiRank.initial))
    )
