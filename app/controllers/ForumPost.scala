package controllers

import lila.app.{ *, given }
import lila.core.i18n.I18nKey as trans
import lila.core.id.{ ForumCategId, ForumTopicSlug }
import lila.msg.MsgPreset

final class ForumPost(env: Env) extends LilaController(env) with ForumController:

  def search(text: String, page: Int) = AuthOrScopedBody(_.Mobile.Forum): _ ?=>
    _ ?=>
      NotForKids:
        if text.trim.isEmpty
        then Redirect(routes.ForumCateg.index)
        else
          for
            ids <- env.forumSearch(text, page)
            posts <- ids.mapFutureList(env.forum.postApi.viewsFromIds)
            pager <- posts.mapFutureResults: post =>
              access
                .isGrantedRead(post.topic)
                .map:
                  lila.forum.PostView.WithReadPerm(post, _)
            page <- renderPage(views.forum.post.search(text, pager))
          yield Ok.rendered(page)

  def create(categId: ForumCategId, slug: ForumTopicSlug, page: Int) = AuthOrScopedBody(_.Mobile.Forum) {
    ctx ?=> me ?=>
      NotForKids:
        NoBot:
          Found(topicApi.show(categId, slug, page)): (categ, topic, posts) =>
            if topic.closed then BadRequest("This topic is closed")
            else if topic.isOld then BadRequest("This topic is archived")
            else
              for
                canModCateg <- access.isGrantedMod(categ.id)
                replyBlocked <- access.isReplyBlockedOnUBlog(topic, canModCateg)
                res <-
                  if replyBlocked then BadRequest.snip(trans.ublog.youBlockedByBlogAuthor()).toFuccess
                  else
                    categ.team.so(env.team.api.isLeader).flatMap { inOwnTeam =>
                      bindForm(forms.post(inOwnTeam))(
                        {
                          case err if unsafeForm(err) => fuccess(UnprocessableEntity(jsonError("unsafeLink")))
                          case err =>
                            CategGrantWrite(categId, tryingToPostAsMod = true):
                              for
                                unsub <- env.timeline.status(s"forum:${topic.id}")
                                canModCateg <- access.isGrantedMod(categ.id)
                                page <- renderPage:
                                  views.forum.topic
                                    .show(
                                      categ,
                                      topic,
                                      posts,
                                      Some(err -> anyCaptcha),
                                      unsub,
                                      canModCateg = canModCateg
                                    )
                              yield BadRequest.rendered(page)
                        },

                        data =>
                          CategGrantWrite(categId, tryingToPostAsMod = ~data.modIcon):
                            limit.forumPost(ctx.ip, rateLimited):
                              submission {
                                for
                                  post <- postApi.makePost(categ, topic, data)
                                  url = routes.ForumPost.redirect(post.id).url
                                yield Redirect(url)
                              }
                      )
                    }
              yield res
  }

  def edit(postId: ForumPostId) = AuthOrScopedBody(_.Mobile.Forum) { ctx ?=> me ?=>
    NotForKids:
      Found(postApi.getPost(postId)): post =>
        for
          teamId <- env.forum.postApi.teamIdOfPost(post)
          inOwnTeam <- teamId.so(env.team.api.isLeader)
          res <- bindForm(forms.postEdit(inOwnTeam, post.text))(
            err =>
              fuccess(UnprocessableEntity(jsonError(if unsafeForm(err) then "unsafeLink" else "invalid"))),
            data =>
              limit.forumPost(ctx.ip, rateLimited):
                submission {
                  for
                    post <- postApi.editPost(
                      postId,
                      data.changes,
                      data.revision,
                      data.attachments
                        .orElse(data.replaceAttachments.contains(true).option(""))
                        .map(_.split(',').filter(_.nonEmpty).toList)
                    )
                    url = routes.ForumPost.redirect(post.id).url
                  yield Redirect(url)
                }
          )
        yield res
  }

  def delete(id: ForumPostId) = AuthOrScopedBody(_.Mobile.Forum) { ctx ?=> me ?=>
    NotForKids:
      Found(postApi.getPost(id).flatMapz(postApi.viewOf)): view =>
        val post = view.post
        if post.userId.exists(_.is(me)) && !post.erased then
          if view.topic.nbPosts == 1 then
            env.forum.delete.deleteTopic(view).inject(Redirect(routes.ForumCateg.show(view.categ.id)))
          else postApi.erasePost(post).inject(Redirect(routes.ForumPost.redirect(id)))
        else
          TopicGrantModById(post.categId, post.topicId):
            env.forum.delete
              .deletePost(view)
              .inject:
                for
                  userId <- post.userId
                  reasonOpt <- forms.deleteWithReason.bindFromRequest().value
                  topic <- topicRepo.forUser(me.some).byId(post.topicId)
                  reason <- reasonOpt.filter(MsgPreset.forumDeletion.presets.contains)
                  preset =
                    if isGranted(_.ModerateForum) then MsgPreset.forumDeletion.byModerator
                    else if topic.exists(_.isUblogAuthor(me)) then
                      MsgPreset.forumDeletion.byBlogAuthor(me.username)
                    else MsgPreset.forumDeletion.byTeamLeader(post.categId)
                do env.msg.api.systemPost(userId, preset(reason, view.logFormatted))
                NoContent
  }

  def relocate(id: ForumPostId) = SecureBody(_.ModerateForum) { ctx ?=> me ?=>
    Found(postApi.getPost(id).flatMapz(postApi.viewOf)): post =>
      forms.relocateTo
        .bindFromRequest()
        .value
        .so: to =>
          env.forum.topicApi
            .relocate(post.topic, to)
            .map: topic =>
              post.post.userId.foreach: op =>
                val newUrl = routes.ForumTopic.show(to, topic.slug, 1).url
                env.msg.api.systemPost(op, MsgPreset.forumRelocation(topic.name, newUrl))
              Redirect(routes.ForumCateg.show(to)).flashSuccess
  }

  def react(categId: ForumCategId, id: ForumPostId, reaction: String, v: Boolean) =
    AuthOrScoped(_.Mobile.Forum) { _ ?=> me ?=>
      NotForKids:
        CategGrantWrite(categId):
          val allowed =
            if categId != lila.forum.ForumCateg.diagnosticId then fuTrue
            else postApi.get(id).flatMapz((topic, _) => access.isGrantedRead(topic))
          FoundSnip(allowed.flatMap(_.so(postApi.react(categId, id, reaction, v)))): post =>
            lila.ui.Snippet(views.forum.post.reactions(post, canReact = true))
    }

  def redirect(id: ForumPostId) = OpenOrScoped(_.Mobile.Forum):
    Found(postApi.urlData(id, ctx.me)):
      case lila.forum.PostUrlData(categ, topic, page, postId) =>
        if !lila.forum.ForumAccess.canViewTopic(categ, topic) then notFound
        else
          val call = routes.ForumTopic.show(categ, topic, page)
          Redirect(s"$call#$postId").withCanonical(call)
