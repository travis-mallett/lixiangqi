package lila.appeal
package ui

import lila.ui.*
import lila.ui.ScalatagsTemplate.{ *, given }

final class AppealUi(helpers: Helpers):
  import helpers.{ *, given }

  def page(title: String)(using Context) =
    Page(title)
      .css("bits.form3")
      .css("bits.appeal")
      .css(Granter.opt(_.Appeals).option("mod.user"))
      .js(esmInit("bits.appeal") ++ Granter.opt(_.Appeals).so(Esm("mod.user")))

  def renderUser(appeal: Appeal, userId: UserId, asMod: Boolean)(using Context) =
    if appeal.user.is(userId) then userIdLink(userId.some, params = asMod.so("?mod"))
    else if userId.is(UserId.lichess) then userIdLink(UserId.lichess.some)
    else
      span(
        userIdLink(UserId.lichess.some),
        Granter.opt(_.Appeals).option(frag(" (", userIdLink(userId.some), ")"))
      )

  def modSection(section: Tag)(ap: Appeal)(using Translate): Frag =
    section(
      strong(cls := "text inline")(trans.web.appealAppealStatus.txt()),
      strong(cls := "fat")(a(href := ap.modShowUrl)(ap.status.key))
    )

  def backLink =
    a(href := routes.Appeal.modQueue, dataIcon := Icon.LessThan, cls := "text")

  def list(user: User, appeals: List[Appeal])(using Context) =
    val muted = appeals.exists(_.muted)
    page(s"Appeals by ${user.username}"):
      main(cls := "box box-pad appeal")(
        div(cls := "box__top"):
          h1(backLink, "Appeals by ", userIdLink(user.some), muted.option(frag(nbsp, "(muted)")))
        ,
        table(cls := "appeal-list slist")(
          thead(
            tr(
              th(trans.web.appealTopic.txt()),
              th(trans.web.appealStatus.txt()),
              th(trans.web.appealMessages.txt()),
              th(trans.web.appealMods.txt()),
              th(trans.web.appealCreated.txt()),
              th(trans.web.appealUpdated.txt())
            )
          ),
          tbody:
            appeals.map: ap =>
              tr(
                td(a(href := ap.modShowUrl)(strong(ap.topic.key))),
                td:
                  ap.closedUntil.fold[Frag](ap.status.key): until =>
                    frag("paused until ", showDate(until))
                ,
                td(ap.msgs.size.toString),
                td(fragList(ap.modIds.map(some).map(userIdLink(_)))),
                td(momentFromNowOnce(ap.createdAt)),
                td(momentFromNowOnce(ap.updatedAt))
              )
        )
      )
