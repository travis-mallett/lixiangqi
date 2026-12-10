package views

import play.api.libs.json.Json
import lila.app.UiEnv.{ *, given }

object openingTrainer:
  def apply(explorerEndpoint: String)(using ctx: Context) =
    Page(trans.openingTrainer.title.txt())
      .css("openingTrainer")
      .i18n(_.study, _.openingTrainer)
      .csp(_.withWebAssembly)
      .flag(_.crossSiteIsolation)
      .js(
        PageModule(
          "xiangqi.openingTrainer",
          Json.obj(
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
      .body(main(id := "opening-trainer", cls := "box")(h1(trans.openingTrainer.title())))
