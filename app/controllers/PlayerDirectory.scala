package controllers

import play.api.mvc.*

import lila.app.{ *, given }
import lila.core.playerDirectory.DirectoryPlayerOrder
import lila.playerDirectory.DirectoryPlayer

final class PlayerDirectory(env: Env) extends LilaController(env):

  import env.playerDirectory.json.given
  private def playerUrl(player: DirectoryPlayer) = routes.PlayerDirectory.show(player.id, player.slug)

  def index(page: Int, q: Option[String] = None) = Open:
    Reasonable(page, env.playerDirectory.paginator.maxPage, notFound):
      val order = get("order").flatMap(DirectoryPlayerOrder.byKey.get) | DirectoryPlayerOrder.default
      env.playerDirectory
        .search(q, page, order)
        .flatMap:
          case Left(p) => Redirect(playerUrl(p.player))
          case Right(pager) if missingPage(page, pager) => notFound
          case Right(pager) =>
            renderPage(views.playerDirectory.player.index(pager, q.so(_.trim), order)).map(Ok.rendered(_))

  def show(id: lila.core.playerDirectory.PlayerId, slug: String, page: Int) = Open:
    WithProxy:
      limit.enumeration.directoryPlayer(rateLimited):
        env.playerDirectory.repo.player
          .fetch(id)
          .flatMap:
            case None => NotFound.page(views.playerDirectory.player.notFound(id))
            case Some(player) =>
              if player.slug != slug then Redirect(playerUrl(player))
              else
                for
                  user <- env.title.api.publicUserOf(player.id)
                  isFollowing <- ctx.userId.so(env.playerDirectory.repo.follower.isFollowing(_, id))
                  rendered <- renderPage(
                    views.xiangqi.databasePlayer(
                      env.fishnet.explorerEndpoint,
                      player.id.value,
                      lila.app.mashup.CatalogRecord(
                        player.displayName.value,
                        player.stats.games,
                        None,
                        player.stats.lastPlayedAt
                      ),
                      Some(views.playerDirectory.player.profile(player, isFollowing, user)),
                      Some(player.displayName.value),
                      Some(playerUrl(player))
                    )
                  )
                yield Ok.rendered(rendered)

  def follow(playerId: lila.core.playerDirectory.PlayerId, follow: Boolean) = AuthOrScopedBody(_.Web.Mobile):
    _ ?=>
      me ?=>
        val f = if follow then env.playerDirectory.repo.follower.follow
        else env.playerDirectory.repo.follower.unfollow
        for _ <- f(me.userId, playerId) yield NoContent

  def apiShow(id: lila.core.playerDirectory.PlayerId) = Anon:
    WithProxy:
      limit.enumeration.directoryPlayer(rateLimited):
        Found(env.playerDirectory.playerApi.withFollow(id))(JsonOk)

  def apiRatings(id: lila.core.playerDirectory.PlayerId) = Anon:
    WithProxy:
      limit.enumeration.directoryPlayer(rateLimited):
        JsonOk(env.playerDirectory.playerApi.getRatings(id).map(_.toJson))

  def apiSearch(q: String) = Anon:
    env.playerDirectory
      .search(q.some, 1, DirectoryPlayerOrder.default)
      .map(_.fold(Seq(_), _.currentPageResults))
      .map(JsonOk)

  def federations(page: Int) = Open:
    env.playerDirectory.paginator
      .federations(page)
      .flatMap: feds =>
        if missingPage(page, feds) then notFound
        else Ok.page(views.playerDirectory.federation.index(feds))

  def federation(slug: String, page: Int) = Open:
    Reasonable(page, env.playerDirectory.paginator.maxPage, notFound):
      Found(env.playerDirectory.federationApi.find(slug)): fed =>
        if slug != fed.slug then Redirect(routes.PlayerDirectory.federation(fed.slug, page))
        else
          env.playerDirectory.paginator
            .federationPlayers(fed, page)
            .flatMap: players =>
              if missingPage(page, players) then notFound
              else
                val playersList = views.playerDirectory.playerUi.playerList(
                  players,
                  DirectoryPlayerOrder.default,
                  routes.PlayerDirectory.federation(fed.slug, _),
                  sortable = false
                )
                Ok.page(views.playerDirectory.federation.show(fed, playersList, page))

  def playerPhoto(id: lila.core.playerDirectory.PlayerId) =
    SecureBody(lila.web.HashedMultiPart(parse))(_.DirectoryPlayer) { ctx ?=> _ ?=>
      Found(env.playerDirectory.repo.player.fetch(id)): p =>
        ctx.body.body.file("photo") match
          case Some(photo) =>
            for
              pic <- env.playerDirectory.playerApi.uploadPhoto(p, photo)
              picUrl = DirectoryPlayer.PlayerPhoto(env.memo.picfitUrl, pic.id, _.Small)
              _ <- env.irc.api.directoryPhoto(playerUrl(p).url, picUrl)
            yield Redirect(playerUrl(p))
          case None => Redirect(playerUrl(p))
    }

  def playerUpdate(id: lila.core.playerDirectory.PlayerId) = SecureBody(_.DirectoryPlayer) { ctx ?=> _ ?=>
    Found(env.playerDirectory.repo.player.fetch(id)): p =>
      bindForm(DirectoryPlayer.form.edit(p, ctx.lang.code))(
        errors => fuccess(BadRequest(errors.errors.map(rawFormMessage).mkString("; "))),
        edit => env.playerDirectory.playerApi.edit(p, ctx.lang.code, edit).inject(Redirect(playerUrl(p)))
      )
  }
