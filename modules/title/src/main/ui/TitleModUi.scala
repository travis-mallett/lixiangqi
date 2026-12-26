package lila.title
package ui

import lila.core.config.NetDomain
import lila.ui.*

import ScalatagsTemplate.{ *, given }

final class TitleModUi(helpers: Helpers)(ui: TitleUi)(using NetDomain):
  import helpers.{ *, given }

  def queue(reqs: List[TitleRequest])(using ctx: Context): Frag =
    table(cls := "slist slist-pad see title-queue")(
      thead(tr(th("By"), th("As"), th(trans.web.titleDate.txt()), th)),
      tbody(
        reqs.map: r =>
          tr(
            td(userIdLink(r.userId.some, params = "?mod")),
            td(userTitleTag(r.data.title), " ", r.data.realName),
            td(momentFromNow(r.history.head.at)),
            td(
              a(href := routes.TitleVerify.show(r.id), cls := "button button-empty")(
                trans.web.titleView.txt()
              )
            )
          )
      )
    )

  def show(
      req: TitleRequest,
      user: User,
      directory: Option[Frag],
      similar: List[TitleRequest],
      modZone: Frag
  )(using
      Context
  ) =
    def pictureIfGranted(tag: TitleRequest.Tag) =
      (req.picture(tag).isDefined && Granter.opt(_.TitleRequest)).option:
        a(href := routes.TitleVerify.document(req.id, tag.toString))(ui.thumbnail(req, tag, 500))
    Page(s"${user.username}'s title verification")
      .css("bits.titleRequest")
      .css(Granter.opt(_.AccountInfo).option("mod.user"))
      .js(esmInitBit("titleRequest") ++ Granter.opt(_.AccountInfo).so(Esm("mod.user"))):
        main(cls := "box box-pad page title-mod")(
          div(cls := "box__top")(
            h1("Title verification by ", userLink(user), " ", showStatus(req.status)),
            div(cls := "box__top__actions")(
              a(
                cls := "button button-empty mod-zone-toggle",
                href := routes.User.mod(user.id),
                titleOrText("Mod zone (Hotkey: m)"),
                dataIcon := Icon.Agent
              )
            )
          ),
          standardFlash,
          modZone,
          div(cls := "title-mod__history")(
            h2(trans.web.titleHistory.txt()),
            table(cls := "slist")(
              req.history.toList.reverse.map: h =>
                tr(
                  td(momentFromNow(h.at)),
                  td(showStatus(h.status)),
                  td(h.status.textOpt)
                )
            )
          ),
          div(cls := "title-mod__similar")(
            h2(trans.web.titleSimilarRequests.txt()),
            table(cls := "slist")(
              similar.map: r =>
                tr(
                  td(userIdLink(r.userId.some, params = "?mod")),
                  td(userTitleTag(r.data.title), " ", r.data.realName),
                  td(showStatus(r.status), nbsp, momentFromNow(r.history.head.at)),
                  td(
                    a(href := routes.TitleVerify.show(r.id), cls := "button button-empty")(
                      trans.web.titleViewRequest.txt()
                    )
                  )
                )
            )
          ),
          div(cls := "title-mod__data")(
            h2(trans.web.titleApplication.txt()),
            table(cls := "slist")(
              tr(th(trans.web.titleStatus.txt()), td(showStatus(req.status))),
              tr(th(trans.web.titleRequestedTitle.txt()), td(userTitleTag(req.data.title))),
              req.approved
                .option(tr(th(trans.web.titleAwardedTitle.txt()), td(userTitleTag(req.confirmedTitle)))),
              tr(
                th(trans.web.titlePublic.txt()),
                td(if req.data.public then goodTag(trans.site.yes.txt()) else badTag(trans.site.no.txt()))
              ),
              tr(
                th(trans.web.titleCoach.txt()),
                td(if req.data.coach then goodTag(trans.site.yes.txt()) else badTag(trans.site.no.txt()))
              ),
              tr(th(trans.web.titleRealName.txt()), td(req.data.realName)),
              tr(
                th(trans.web.titleXiangqiPlayerProfile.txt()),
                td(
                  req.data.playerId match
                    case Some(id) =>
                      directory match
                        case Some(found) => found
                        case None => badTag(trans.web.titleInvalidPlayerId(strong(id)))
                    case None => trans.web.titleNoPlayerId.txt()
                )
              ),
              tr(
                th(trans.web.titleNationalFederation.txt()),
                td(req.data.federationUrl match
                  case Some(url) => a(href := url.toString, targetBlank)(url.toString)
                  case None => trans.web.titleNoPlayerId.txt())
              ),
              pictureIfGranted(TitleRequest.Tag.idDocument).map: idPic =>
                tr(
                  th(trans.web.titleIDDocument.txt()),
                  td(idPic)
                ),
              pictureIfGranted(TitleRequest.Tag.selfie).map: selfiePic =>
                tr(
                  th(trans.web.titleSelfie.txt()),
                  td(selfiePic)
                ),
              tr(th(trans.web.titleComment.txt()), td(req.data.comment.map(richText(_))))
            )
          ),
          Granter
            .opt(_.TitleRequest)
            .option(
              div(cls := "title-mod__actions")(
                postForm(action := routes.TitleVerify.process(req.id))(
                  form3
                    .group(
                      lila.title.TitleForm.process("text"),
                      "Ask for modifications"
                    )(form3.textarea(_)(rows := 2, required)),
                  form3.group(lila.title.TitleForm.process("award"), "Title to award")(field =>
                    form3.select(
                      field.copy(value = Some(req.confirmedTitle.value)),
                      titleChoices,
                      default = Some("Select verified title")
                    )
                  ),
                  form3.actions(
                    submitButton(
                      cls := "button button-red button-empty button-fat",
                      name := "action",
                      value := "reject",
                      if req.status.is(_.rejected)
                      then disabled := true
                      else attr("formnovalidate").empty
                    )("Reject request"),
                    submitButton(
                      cls := "button button-blue button-fat",
                      name := "action",
                      value := "feedback"
                    )(
                      "Ask for modifications"
                    ),
                    submitButton(
                      cls := "button button-green button-fat",
                      name := "action",
                      value := "approve",
                      attr("formnovalidate").empty
                    )(
                      "Approve request"
                    )
                  )
                )
              )
            )
        )

  private def showStatus(status: TitleRequest.Status) =
    span(cls := s"title__status title__status--${status.name}")(status.name)
