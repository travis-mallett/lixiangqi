package views.tv

import play.api.libs.json.*

import lila.app.UiEnv.{ *, given }

val ui = lila.tv.ui.TvUi(helpers)(views.game.ui, views.tournament.ui.tournamentLink(_))

def otherVariants(
    champions: lila.tv.Tv.Champions,
    games: List[Game],
    recent: List[Game],
    kingdoms: List[lila.threeKingdoms.KingdomGame],
    pastKingdoms: List[lila.threeKingdoms.GamePreview],
    baseUrl: String
)(using Context) =
  val live = games.filter(_.isBeingPlayed)
  val ids = live.map(_.id).toSet ++ kingdoms.map(_.id)
  ui.gamesPage(
    lila.tv.Tv.Channel.OtherVariants,
    champions,
    baseUrl,
    live.map(g => views.game.mini(Pov.naturalOrientation(g))) ++ kingdoms.map(g =>
      views.threeKingdoms.televisionCard(lila.threeKingdoms.GamePreview(g.id, g.position, g.seats))
    ),
    recent.filterNot(g => ids(g.id)).map(g => views.game.mini(Pov.naturalOrientation(g))) ++
      pastKingdoms.filterNot(g => ids(g.id)).map(views.threeKingdoms.televisionCard),
    trans.site.recentGames()
  ).js(esmInit("threeKingdoms.mini"))

def index(
    channel: lila.tv.Tv.Channel,
    champions: lila.tv.Tv.Champions,
    pov: Pov,
    data: JsObject,
    cross: Option[lila.game.Crosstable.WithMatchup],
    history: List[Pov]
)(using Context) =
  val title = s"${channel.name} TV: ${playerText(pov)} vs ${playerText(!pov)}"
  val page = views.round.ui.RoundPage(pov.game.variant, title)
  val roundApp = views.round.ui.roundAppPreload(pov)
  ui.index(channel, champions, pov, data, cross, history)(page)(roundApp)

def embed(pov: Option[Pov], channelKey: Option[String])(using EmbedContext) =
  val dataStreamUrl = channelKey.fold("/tv/feed?bc=1")(key => s"/tv/${key}/feed?bc=1")
  views.base.embed.minimal(
    title = trans.web.tvLixiangqiXiangqiTV.txt(),
    cssKeys = List("bits.tv.embed"),
    modules = Esm("site.tvEmbed"),
    i18nModules = if channelKey.contains("banqi") then List(_.site) else Nil
  )(
    attr("data-stream-url") := dataStreamUrl,
    div(id := "featured-game", cls := "embedded", title := trans.web.tvLixiangqiTV.txt())(
      pov.fold[Frag](p(role := "status")(trans.site.noGameFound())) { p =>
        views.game.mini.tvEmbed(p, channelKey)
      }
    )
  )
