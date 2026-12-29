package views.bookmark

import play.api.libs.json.Json
import lila.app.UiEnv.{ *, given }

def toggle(g: Game, bookmarked: Boolean)(using ctx: Context) =
  if ctx.isAuth then
    button(
      cls := List("bookmark" -> true, "bookmarked" -> bookmarked),
      tpe := "button",
      attr("data-bookmark") := Json.stringify(Json.obj("kind" -> "game", "ref" -> g.id.value)),
      attr("aria-pressed") := bookmarked.toString,
      attr("aria-label") := trans.site.bookmarkThisGame.txt(),
      title := trans.site.bookmarkThisGame.txt()
    )(span(cls := "bookmark-count")((g.bookmarks > 0).option(g.bookmarks)))
  else if g.bookmarks > 0 then
    span(cls := "bookmark")(span(dataIcon := Icon.StarOutline, cls := "is3")(g.bookmarks))
  else emptyFrag
