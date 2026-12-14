package views.user

import lila.app.UiEnv.*
import lila.core.rank.RankTrackId
import lila.core.perf.UserWithPerfs
import lila.core.user.{ FlagCode, LightPerf, LightRank }

object list:

  private lazy val ui = lila.user.ui.UserList(helpers, bits)

  def apply(
      online: List[UserWithPerfs],
      anonymous: Int,
      leaderboards: List[(RankTrackId, List[LightRank], Option[lila.user.XiangqiPersonalRank])],
      puzzles: Option[List[LightPerf]],
      flags: Map[UserId, FlagCode],
      other: List[(lila.xiangqi.GameVariant, List[(lila.core.LightUser, lila.core.variantStats.Stats)])]
  )(using Context) =
    ui.page(online, anonymous, leaderboards, puzzles, flags, other)

  def bots(users: List[UserWithPerfs])(using Context) = ui.bots(users)
