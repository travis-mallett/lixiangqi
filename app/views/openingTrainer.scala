package views

import play.api.libs.json.Json
import lila.app.UiEnv.{ *, given }

object openingTrainer:
  def apply()(using ctx: Context) =
    Page(trans.openingTrainer.title.txt())
      .css("openingTrainer")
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
            "highlight" -> ctx.pref.highlight
          )
        )
      )
      .body(main(id := "opening-trainer", cls := "box")(h1(trans.openingTrainer.title())))
