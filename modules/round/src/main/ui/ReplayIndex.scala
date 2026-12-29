package lila.round.ui

import lila.core.game.Game
import lila.core.id.{ GameId, TourId }

object ReplayIndex:
  // Avoid querying the tournament repository for ordinary games. The caller still
  // has to verify the public schedule before publishing the score.
  def event(game: Game): Option[TourId] =
    game.tournamentId.filter: _ =>
      game.finished && game.status != chess.Status.Cheat && game.nonAi && !game.isPgnImport &&
        !game.hasFewerMovesThanExpected && game.userIds.distinct.size == 2 && !game.variantAssisted &&
        game.metadata.kidsBotProfile.isEmpty && game.nativeVariant == lila.xiangqi.GameVariant.Xiangqi &&
        game.normalVariantStart && game.xiangqi.wxf.nonEmpty

  def publicPath(id: GameId, path: String): Boolean =
    val base = s"/${id.value}"
    path == base || path == s"$base/white" || path == s"$base/black"
