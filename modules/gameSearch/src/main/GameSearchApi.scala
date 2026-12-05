package lila.gameSearch

import lila.db.paginator.Adapter
import scalalib.paginator.Paginator

final class GameSearchApi(
    gameRepo: lila.core.game.GameRepo,
    userApi: lila.core.user.UserApi,
    maxPerPage: MaxPerPage
)(using Executor):

  def apply(query: SearchData, page: Int): Fu[Paginator[Game]] =
    import gameRepo.gameHandler
    Paginator(
      adapter = Adapter[Game](
        gameRepo.coll,
        NativeGameQuery.selector(query),
        none,
        NativeGameQuery.sort(query),
        _.sec
      ),
      currentPage = page,
      maxPerPage = maxPerPage
    )

  def validateAccounts(query: SearchData, forMod: Boolean): Fu[Boolean] =
    fuccess(forMod) >>| userApi.containsDisabled(List(query.players.cleanA, query.players.cleanB).flatten).not
