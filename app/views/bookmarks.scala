package views

import lila.app.UiEnv.{ *, given }

object bookmarks:
  def apply()(using Context): Page =
    Page(trans.site.bookmarks.txt())
      .flag(_.noRobots)
      .css("site.bookmarks")
      .js(esmInit("site.bookmarks"))
      .body(main(id := "bookmarks", cls := "box")(h1(trans.site.bookmarks())))
