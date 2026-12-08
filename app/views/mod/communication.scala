package views.mod

import lila.app.UiEnv.{ *, given }
import lila.core.shutup.PublicLine
import lila.mod.IpRender.RenderIp
import lila.mod.UserWithModlog
import lila.shutup.Analyser

def communication(
    timeline: lila.api.ModTimeline,
    players: List[(Pov, lila.chat.MixedChat)],
    convos: List[lila.msg.ModMsgConvo],
    publicLines: List[PublicLine],
    logins: lila.security.UserLogins.TableData[UserWithModlog],
    appeals: List[lila.appeal.Appeal],
    priv: Boolean
)(using Context, Me, RenderIp) =
  val u = timeline.user
  Page(s"${u.username} communications")
    .css("mod.communication")
    .css(isGranted(_.UserModView).option("mod.user"))
    .js(isGranted(_.UserModView).option(Esm("mod.user"))):
      main(id := "communication", cls := "box box-pad")(
        commUi.commsHeader(u, priv),
        isGranted(_.AccountInfo).option:
          frag(
            div(cls := "mod-zone mod-zone-full none"),
            views.user.mod.otherUsers(u, logins, appeals)(cls := "mod-zone communication__logins")
          )
        ,
        views.mod.timeline.renderComm(timeline),
        priv.option(
          frag(
            commUi.privateChats(u, players),
            h2(trans.web.modRecentInboxMessages.txt()),
            div(cls := "threads")(
              convos.nonEmpty.option:
                convos.map: modConvo =>
                  div(cls := "thread")(
                    p(cls := "title")(
                      strong(userLink(modConvo.contact)),
                      modConvo.contact.marks.troll.option:
                        span(cls := "user_marks")(iconTag(Icon.BubbleSpeech))
                      ,
                      modConvo.relations.in
                        .exists(_.isFollow)
                        .option:
                          span(cls := "friend_title")(
                            trans.web.modIsFollowingThisUser.txt(),
                            br
                          )
                    ),
                    table(cls := "slist")(
                      tbody(
                        modConvo.truncated.option:
                          div(cls := "truncated-convo")(
                            s"Truncated, showing last ${modConvo.msgs.length} messages"
                          )
                        ,
                        modConvo.msgs.reverse.map: msg =>
                          val author = msg.user.is(u)
                          tr(cls := List("post" -> true, "author" -> author))(
                            td(pastMomentServer(msg.date)),
                            td(strong(if author then u.username else modConvo.contact.username)),
                            td(cls := "message")(
                              msg.deletedAt.map(date =>
                                p(cls := "bad")(trans.inbox.deleted.txt(), " · ", pastMomentServer(date))
                              ),
                              Analyser.highlightBad(msg.text),
                              msg.history.nonEmpty.option(
                                details(
                                  summary(trans.inbox.editHistory.txt()),
                                  msg.history.map(v =>
                                    p(pastMomentServer(v.date), " · ", Analyser.highlightBad(v.text))
                                  )
                                )
                              )
                            )
                          )
                      )
                    )
                  )
            )
          )
        ),
        commUi.publicChats(u, publicLines, publicLineSource)
      )
