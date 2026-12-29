package lila.bookmark

import com.softwaremill.macwire.*

import lila.core.config.*

@Module
final class Env(
    db: lila.db.Db,
    gameApi: lila.core.game.GameApi,
    gameRepo: lila.core.game.GameRepo,
    relations: lila.core.relation.RelationApi
)(using Executor):

  private lazy val bookmarkColl = db(CollName("bookmark"))

  lazy val visibility = new GameVisibility(relations.filterBlocking)

  lazy val paginator = wire[PaginatorBuilder]

  lazy val library = new Library(bookmarkColl, db(CollName("bookmark_folder")), gameRepo.coll.name)

  lazy val api = wire[BookmarkApi]

  def exists: lila.core.misc.BookmarkExists = api.exists
