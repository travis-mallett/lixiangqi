package lila.bookmark

import lila.core.game.{ Game, GameApi }
import lila.db.dsl.{ *, given }

final class BookmarkApi(
    val coll: Coll,
    gameApi: GameApi,
    paginator: PaginatorBuilder,
    val visibility: GameVisibility,
    val library: Library
)(using Executor):

  def exists(gameId: GameId, userId: UserId): Fu[Boolean] =
    coll.exists($id(Target("game", gameId.value).id(userId)))

  def exists(game: Game, userId: UserId): Fu[Boolean] =
    (game.bookmarks > 0).so(exists(game.id, userId))

  def exists(game: Game, user: Option[UserId]): Fu[Boolean] =
    user.so { exists(game, _) }

  def filterGameIdsBookmarkedBy(games: Seq[Game], user: Option[User]): Fu[Set[GameId]] =
    user.so: u =>
      val candidateIds = games.collect { case g if g.bookmarks > 0 => g.id }
      candidateIds.nonEmpty.so:
        coll.secondary
          .distinctEasy[GameId, Set]("g", $doc("u" -> u.id, "g".$in(candidateIds)))

  private def changeCount(updateProxy: GameId => Update[Game] => Funit)(id: GameId, by: Int): Funit =
    gameApi.incBookmarks(id, by) >> updateProxy(id)(g => g.copy(bookmarks = g.bookmarks + by))

  // Only the winner of a concurrent insert/delete adjusts the denormalised game count.
  // Three-seat games have a separate aggregate and no two-player counter.
  def save(updateProxy: GameId => Update[Game] => Funit)(
      user: UserId,
      target: Target,
      preview: Preview
  ): Fu[Boolean] =
    library
      .insert(user, target, preview.title)
      .flatMap: created =>
        (created && target.kind == "game" && !preview.variant.contains("threeKingdoms"))
          .so(changeCount(updateProxy)(GameId(target.ref), 1))
          .inject(created)

  def remove(updateProxy: GameId => Update[Game] => Funit)(
      user: UserId,
      ids: List[String],
      edited: Option[Long]
  ): Fu[Boolean] =
    // Use the stored game reference, never a game id supplied separately by a client.
    ids.distinct.foldLeft(fuccess(true)): (acc, id) =>
      acc.flatMap: previous =>
        library
          .remove(user, id, edited)
          .flatMap: removed =>
            removed
              .flatMap(_.getAsOpt[GameId]("g"))
              .so(changeCount(updateProxy)(_, -1))
              .inject(previous && (edited.isEmpty || removed.isDefined))

  def toggle(updateProxy: GameId => Update[Game] => Funit)(
      gameId: GameId,
      userId: UserId,
      v: Option[Boolean]
  ): Funit =
    val target = Target("game", gameId.value)
    v.fold(exists(gameId, userId).map(!_))(fuccess)
      .flatMap:
        case true =>
          library.insert(userId, target, gameId.value).flatMap(_.so(changeCount(updateProxy)(gameId, 1)))
        case false => remove(updateProxy)(userId, List(target.id(userId)), None).void

  def countByUser(user: User): Fu[Int] = coll.countSel(userIdQuery(user.id))

  def setForMultiPlayer(gameId: GameId, userId: UserId, value: Boolean): Funit =
    val target = Target("game", gameId.value)
    if value then library.insert(userId, target, gameId.value).void
    else library.remove(userId, target.id(userId), None).void

  def gamePaginatorByUser(user: User, page: Int) = paginator.byUser(user, page)

  def userIdQuery(userId: UserId) = Library.games(userId)

  lila.common.Bus.sub[lila.core.user.UserDelete]: del =>
    library.erase(del.id, id => gameApi.incBookmarks(id, -1))
