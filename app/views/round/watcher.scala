package views.round

import play.api.libs.json.{ JsObject, Json }

import lila.app.UiEnv.{ *, given }
import lila.round.RoundGame.secondsSinceCreation

def watcher(
    pov: Pov,
    data: JsObject,
    tour: Option[lila.tournament.TourAndTeamVs],
    simul: Option[lila.simul.Simul],
    cross: Option[lila.game.Crosstable.WithMatchup],
    userTv: Option[User] = None,
    chatOption: Option[lila.chat.UserChat.Mine],
    bookmarked: Boolean
)(using ctx: Context) =

  val chatJson = chatOption.map: c =>
    views.chat.json(
      c.chat,
      c.lines,
      name = trans.site.spectatorRoom.txt(),
      timeout = c.timeout,
      withNoteAge = ctx.isAuth.option(pov.game.secondsSinceCreation),
      public = true,
      resource = lila.core.chat.PublicSource.Watcher(pov.gameId),
      voiceChat = ctx.canVoiceChat,
      opponentId = pov.opponent.userId
    )

  ui.RoundPage(pov.game.variant, s"${gameVsText(pov.game, withRatings = true)} • spectator")
    .js(roundNvuiTag)
    .js(
      PageModule(
        "round",
        Json.obj(
          "data" -> data,
          "chat" -> chatJson
        )
      )
    )
    .graph(ui.povOpenGraph(pov))
    .flag(_.zen):
      main(cls := "round")(
        st.aside(cls := "round__side")(
          side(pov, data, tour, simul, userTv, bookmarked),
          chatOption.map(_ => views.chat.frag)
        ),
        ui.roundAppPreload(pov),
        div(cls := "round__underboard")(views.game.ui.crosstable.option(cross, pov.game)),
        div(cls := "round__underchat")(underchat(pov.game))
      )

// A public schedule and a complete, competitive score distinguish durable game
// records from live boards, invitations, private events and practice positions.
def replayScore(pov: Pov, tour: Option[lila.tournament.Tournament], graph: OpenGraph)(using
    ctx: Context
): Option[Frag] =
  for
    id <- lila.round.ui.ReplayIndex.event(pov.game)
    event <- tour if event.id == id && event.isScheduled && !event.isPrivate && !event.isTeamRelated
    if lila.round.ui.ReplayIndex.publicPath(pov.gameId, ctx.req.path) && !ctx.req.queryString.contains(
      "draft"
    )
  yield
    val moves = pov.game.xiangqi.wxf
      .grouped(2)
      .zipWithIndex
      .map { (pair, index) =>
        s"${index + 1}. ${pair.mkString(" ")}"
      }
      .mkString(" ")
    frag(
      h1(graph.title),
      p(graph.description),
      a(href := routes.Tournament.show(id))(event.name()),
      p(cls := "replay-score")(moves)
    )

def crawler(pov: Pov, tour: Option[lila.tournament.Tournament])(using Context) =
  val graph = ui.povOpenGraph(pov)
  val score = replayScore(pov, tour, graph)
  Page(graph.title)
    .css("round")
    .flag(_.noRobots, score.isEmpty)
    .flag(_.zoom)
    .graph(graph):
      main(cls := "round")(
        st.aside(cls := "round__side")(
          views.game.side.meta(pov, none, none, none, none, bookmarked = false),
          div(score.getOrElse(frag(h1(graph.title), p(graph.description))))
        ),
        div(cls := "round__board main-board")(ui.povChessground(pov))
      )
