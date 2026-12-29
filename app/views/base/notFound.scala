package views.base

import lila.app.UiEnv.{ *, given }

def notFound(msg: Option[String])(using Context) =
  Page(msg | trans.web.basePageNotFoundTitle.txt())
    .flag(_.noRobots)
    .css("bits.not-found"):
      main(cls := "not-found page-small box box-pad")(
        header(
          h1("404"),
          div(
            strong(trans.web.basePageNotFound.txt()),
            msg.map(em(_)),
            p(trans.web.baseReturnToHomepage(a(href := routes.Lobby.home)(trans.web.baseTheHomepage.txt())))
          )
        )
      )

def notFoundEmbed(msg: Option[String])(using EmbedContext) =
  views.base.embed
    .site(title = msg | trans.web.basePageNotFoundTitle.txt(), cssKeys = List("bits.not-found-embed"))(
      main(cls := "not-found page-small box box-pad")(
        header(
          h1("404"),
          div(
            strong(trans.web.basePageNotFound.txt()),
            msg.map(em(_))
          )
        )
      )
    )
