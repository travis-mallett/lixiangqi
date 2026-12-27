package lila.title
package ui

import play.api.data.Form

import lila.ui.*

import ScalatagsTemplate.{ *, given }

final class TitleUi(helpers: Helpers):
  import helpers.{ *, given }

  def index(page: Page, intro: Frag)(using Translate) =
    page.css("bits.page"):
      frag(
        intro,
        br,
        br,
        br,
        div(style := "text-align: center;")(
          a(cls := "button button-fat", href := routes.TitleVerify.form)(trans.web.titleVerifyYourTitle.txt())
        )
      )

  def create(page: Page, form: Form[TitleRequest.FormData])(using Context) =
    page:
      frag(
        h1(cls := "box__top")(page.title),
        postForm(cls := "form3", action := routes.TitleVerify.create)(
          dataForm(form),
          form3.action(form3.submit("Next"))
        )
      )

  def edit(page: Page, form: Form[TitleRequest.FormData], req: TitleRequest)(using Context) =
    page
      .js(esmInitBit("titleRequest")):
        frag(
          h1(cls := "box__top")(page.title),
          standardFlash,
          showStatus(req),
          if req.status.is(_.approved)
          then a(href := routes.TitleVerify.form)(trans.web.titleMakeANewTitleRequest.txt())
          else if req.status.is(_.rejected) then
            req.isRejectedButCanTryAgain.option:
              postForm(action := routes.TitleVerify.retry(req.id))(
                submitButton(cls := "button")(trans.site.retry())
              )
          else showForms(req, form)
        )

  private def showForms(req: TitleRequest, form: Form[TitleRequest.FormData])(using Context) =
    frag(
      div(cls := "title__images")(
        imageByTag(
          req,
          TitleRequest.Tag.idDocument,
          name = "Identity document",
          help = div(
            p(trans.web.titleIDCardPassportOrDriversLicense.txt()),
            p(trans.streamer.maxSize(s"${lila.memo.PicfitApi.uploadMaxMb}MB."))
          )
        ),
        imageByTag(
          req,
          TitleRequest.Tag.selfie,
          name = "Your picture",
          help = div(
            p("""A picture of yourself holding up a piece of paper, with the required text:"""),
            pre("""Official LiXiangQi verification
My LiXiangQi account is [your username]
Today's date is [current date]""")
          )
        )
      ),
      postForm(cls := "form3", action := routes.TitleVerify.update(req.id))(
        dataForm(form),
        form3.action(form3.submit("Update and send for review"))
      ),
      postForm(cls := "form3", action := routes.TitleVerify.cancel(req.id))(
        form3.action(
          form3.submit("Cancel request and delete form data", icon = Icon.Trash.some)(
            cls := "button-red button-empty yes-no-confirm"
          )
        )(cls := "title__cancel")
      )
    )

  private def showStatus(req: TitleRequest)(using Translate) =
    import TitleRequest.Status
    div(cls := "title__status-full")(
      statusFlair(req),
      div(cls := "title__status__body")(
        req.status match
          case Status.building => frag(trans.web.titlePleaseUploadTheRequiredDocumentsToConfirm.txt())
          case Status.pending(_) =>
            frag(
              h2(trans.web.titleAllSetYourRequestIsPending.txt()),
              "A moderator will review it shortly. You will receive a Lichess message once it is processed."
            )
          case Status.approved =>
            h2("Your ", nbsp, userTitleTag(req.confirmedTitle), nbsp, " title has been confirmed!")
          case Status.rejected => h2(trans.web.titleYourRequestHasBeenRejected.txt())
          case Status.imported => h2(trans.web.titleYourRequestHasBeenArchived.txt())
          case Status.feedback(t) => frag(trans.web.titleModeratorFeedback.txt(), br, br, strong(t))
      )
    )

  def statusFlair(req: TitleRequest) = iconFlair:
    Flair:
      req.status.name match
        case "approved" => "activity.sparkles"
        case "rejected" => "symbols.cross-mark"
        case "feedback" => "symbols.speech-balloon"
        case "imported" => "objects.books"
        case _ => "objects.hourglass-not-done"

  private def dataForm(form: Form[TitleRequest.FormData])(using Context) =
    frag(
      form3.globalError(form),
      form3.split(
        form3.group(
          form("title"),
          "Title"
        ): field =>
          form3.select(
            field,
            titleChoices,
            default = "Select your title".some
          ),
        form3.group(
          form("realName"),
          "Full real name",
          half = true
        )(form3.input(_)(autofocus))
      ),
      form3.split(
        form3.group(
          form("playerId"),
          "Your Xiangqi player ID",
          help = frag(trans.web.titleIfYouHaveOne.txt()).some,
          half = true
        )(form3.input(_)),
        form3.group(
          form("federationUrl"),
          "Your national federation profile URL",
          help = frag(trans.web.titleIfYouHaveOne.txt()).some,
          half = true
        )(form3.input(_))
      ),
      form3.split(
        form3.checkboxGroup(
          form("public"),
          frag(trans.web.titlePublicAccount.txt()),
          help = frag(
            trans.web.titleMakesYourRealNameAndXiangqiPlayer.txt()
          ).some,
          half = true
        ),
        form3.checkboxGroup(
          form("coach"),
          frag(trans.web.titleCreateACoachProfile.txt()),
          help = frag(
            "Offer your services as a coach, and appear in the ",
            a(href := routes.Coach.all())(trans.web.titleCoachDirectory.txt()),
            "."
          ).some,
          half = true
        )
      ),
      form3.group(
        form("comment"),
        "Comment",
        help = frag(trans.web.titleOptionalAdditionalInformationForTheModerators.txt()).some,
        half = true
      )(form3.textarea(_)(rows := 4))
    )

  private def imageByTag(t: TitleRequest, tag: TitleRequest.Tag, name: Frag, help: Frag) =
    val hasPicture = t.picture(tag).isDefined
    div(cls := "title-image-edit", data("post-url") := routes.TitleVerify.image(t.id, tag.toString))(
      h2(name),
      (if hasPicture then thumbnail(t, tag, 200)
       else iconTag(Icon.UploadCloud)(cls := "title-image--fallback")) (
        cls := List("drop-target" -> true, "user-image" -> hasPicture),
        attr("draggable") := "true"
      ),
      help
    )

  def thumbnail(t: TitleRequest, tag: TitleRequest.Tag, pixels: Int): Tag =
    img(cls := "title-image", src := routes.TitleVerify.document(t.id, tag.toString), heightA := pixels)
