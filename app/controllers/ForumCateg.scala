package controllers

import lila.app.{ *, given }
import lila.core.id.ForumCategId
import lila.forum.ForumCateg.{ diagnosticId, ublogId }

final class ForumCateg(env: Env) extends LilaController(env) with ForumController with MobileDisplay:

  def index = OpenOrScoped(_.Mobile.Forum):
    NotForKids:
      for
        allTeamIds <- ctx.userId.so(env.team.cached.teamIdsList)
        teamIds <- allTeamIds.filterA:
          env.team.api.forumAccessOf(_).map(_ != lila.core.team.Access.None)
        categs <- postApi.categsForUser(teamIds, ctx.me)
        _ <- env.user.lightUserApi.preloadMany(categs.flatMap(_.lastPostUserId))
        canWrite <- access.isGrantedWrite(lila.forum.ForumCateg.publicBoards.head.id)
        public = categs.forall(_.categ.publicDisplay)
        page <- displayPage(
          if mobileDisplay && public then views.forum.categ.publicDirectory(categs)
          else views.forum.categ.index(categs, canWrite),
          60,
          public
        )
      yield page

  def show(id: ForumCategId, page: Int) = OpenOrScoped(_.Mobile.Forum):
    if id == ublogId && !isGrantedOpt(_.ModerateForum) then Redirect(routes.Ublog.communityAll())
    else if id == diagnosticId && !isGrantedOpt(_.ModerateForum) && !isGrantedOpt(_.Diagnostics) then notFound
    else
      NotForKids:
        Reasonable(page, Max(50), notFound):
          Found(categApi.show(id, page)): (categ, topics) =>
            for
              canRead <- access.isGrantedRead(categ.id)
              canWrite <- access.isGrantedWrite(categ.id)
              stickyPosts <- (page == 1).so(env.forum.topicApi.getSticky(categ))
              _ <- env.user.lightUserApi.preloadMany(topics.currentPageResults.flatMap(_.lastPostUserId))
              res <-
                if canRead then
                  displayPage(
                    views.forum.categ.show(categ, topics, canWrite, stickyPosts),
                    60,
                    categ.publicDisplay
                  )
                else notFound
            yield res

  def modFeed(slug: ForumCategId, page: Int) = Secure(_.ModerateForum) { ctx ?=> _ ?=>
    Found(env.forum.categRepo.byId(slug)): categ =>
      for
        posts <- env.forum.paginator.recent(categ, page)
        postViews <- posts.mapFutureList(env.forum.postApi.views)
        page <- renderPage(views.forum.categ.modFeed(categ, postViews))
      yield Ok.rendered(page)
  }
