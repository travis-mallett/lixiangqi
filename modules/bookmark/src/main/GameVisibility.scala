package lila.bookmark

import lila.core.game.Game

/** Match the spectator rule in Round.watch across previews, history and game export. Only live games viewed
  * by a non-player need a relationship lookup.
  */
final class GameVisibility(blocking: (Iterable[UserId], UserId) => Fu[Set[UserId]])(using Executor):
  def filter[A](viewer: UserId, rows: List[A])(livePlayers: A => List[UserId]): Fu[List[A]] =
    val candidates = rows.map(livePlayers).filterNot(_.contains(viewer)).flatten.distinct
    if candidates.isEmpty then fuccess(rows)
    else
      blocking(candidates, viewer).map: blocked =>
        rows.filter: row =>
          val players = livePlayers(row)
          players.contains(viewer) || !players.exists(blocked)

  def games(viewer: UserId, rows: List[Game]): Fu[List[Game]] =
    filter(viewer, rows)(game => if game.isBeingPlayed then game.userIds else Nil)

  def canView(viewer: UserId, game: Game): Fu[Boolean] = games(viewer, List(game)).map(_.nonEmpty)
