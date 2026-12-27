package lila.threeKingdoms

import lila.core.user.KidMode

final case class GameChat private (id: ChatId, player: Boolean):
  def name = if player then "player" else "spectator"

object GameChat:
  def room(
      game: KingdomGame,
      viewer: Option[UserId],
      kid: KidMode
  )(filterKid: List[UserId] => Fu[Set[UserId]])(using Executor): Fu[Option[GameChat]] =
    if kid.yes then fuccess(None)
    else
      // Seats survive elimination, including a takeback that restores a player's army.
      val seated = viewer.flatMap(game.playerOf).isDefined
      val room = GameChat(ChatId(s"3k:${game.id.value}:${if seated then "p" else "w"}"), seated)
      if seated then filterKid(game.userIds).map(kids => Option.when(kids.isEmpty)(room))
      else fuccess(Some(room))
