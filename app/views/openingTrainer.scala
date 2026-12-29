package views

import play.api.libs.json.Json
import lila.app.UiEnv.{ *, given }
import lila.ui.{ LangPath, Xiangqipedia }

object openingTrainer:
  def apply(explorerEndpoint: String)(using ctx: Context) =
    val title = trans.web.openingTrainerPageTitle.txt()
    val description = trans.web.openingTrainerDescription.txt()
    val t = trans.openingTrainer
    Page(title)
      .graph(title, description, routeUrl(routes.OpeningTrainer.home))
      .hrefLangs(LangPath(routes.OpeningTrainer.home))
      .css("openingTrainer")
      .i18n(_.study, _.openingTrainer)
      .csp(_.withWebAssembly)
      .flag(_.crossSiteIsolation)
      .js(
        PageModule(
          "xiangqi.openingTrainer",
          Json.obj(
            "lobbyUrl" -> langHref(routes.Lobby.home),
            "analysisUrl" -> langHref(routes.UserAnalysis.index),
            "loginUrl" -> langHref(routes.Auth.login),
            "retry" -> trans.openingTrainer.retry.txt(),
            "save" -> trans.site.save.txt(),
            "destination" -> ctx.pref.destination,
            "error" -> trans.openingTrainer.error.txt(),
            "board" -> trans.openingTrainer.board.txt(),
            "moveEvent" -> ctx.pref.moveEvent,
            "animationDuration" -> ctx.pref.animationMillis,
            "highlight" -> ctx.pref.highlight,
            "explorerEndpoint" -> explorerEndpoint
          )
        )
      )
      .body:
        main(id := "opening-trainer", cls := "box box-pad")(
          h1(title),
          details(id := "opening-trainer-guide", attr("open") := "open")(
            summary(strong(t.library())),
            div(cls := "ot-section")(
              p(description),
              p(a(href := Xiangqipedia.centralCannon)(t.centralName()), " · ", t.centralIdea()),
              p(a(href := Xiangqipedia.screenHorses)(t.screenName()), " · ", t.screenIdea()),
              p(a(href := Xiangqipedia.sameDirectionCannons)(t.sameCannonName()), " · ", t.sameCannonIdea()),
              p(a(href := Xiangqipedia.elephantOpening)(t.elephantName()), " · ", t.elephantIdea()),
              p(
                a(href := Xiangqipedia.openings)(trans.site.xiangqiEncyclopedia()),
                " · ",
                a(href := langHref(routes.GameCatalog.index))(t.source())
              )
            )
          )
        )
