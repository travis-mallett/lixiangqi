package views.mod

import lila.app.UiEnv.{ *, given }
import lila.mod.ui.*
import lila.shutup.Analyser.highlightBad
import lila.core.chat.PublicSource
import lila.common.ClientName

lazy val ui = ModUi(helpers)
lazy val userTable = ModUserTableUi(helpers, ui)
lazy val user = ModUserUi(helpers, ui, env.mod.mailerEventsUrl)
lazy val gamify = GamifyUi(helpers)(views.mod.ui.menu("gamify"))
lazy val publicChat = PublicChatUi(helpers)(views.mod.ui.menu("public-chat"), highlightBad)
lazy val commUi = ModCommUi(helpers)(highlightBad)
lazy val inquiryUi = ModInquiryUi(helpers)(publicLineSource, env.mod.presets.getPmPresets, highlightBad)

val timeline = lila.api.ui.ModTimelineUi(helpers)(publicLineSource = publicLineSource)

private def publicLineSource(source: PublicSource)(using Translate, ClientName): Tag = source match
  case PublicSource.GlobalChat =>
    a(href := lila.core.msg.GlobalRoom.path)(trans.inbox.globalChat())
  case PublicSource.Tournament(id) => views.tournament.ui.tournamentLink(id)
  case PublicSource.Simul(id) => views.simul.ui.link(id)
  case PublicSource.Team(id) => teamLink(id)
  case PublicSource.Watcher(id) =>
    a(href := routes.Round.watcher(id, Color.white))(trans.web.modGame.txt(), id)
  case PublicSource.Player(id) =>
    a(href := routes.Round.watcher(id, Color.white))(trans.web.modGame.txt(), id)
  case PublicSource.ThreeKingdoms(id) =>
    a(href := routes.ThreeKingdoms.game(id))(trans.site.threeKingdoms(), " #", id)
  case PublicSource.Study(id) => a(href := routes.Study.show(id))(trans.web.modStudy.txt(), id)
  case PublicSource.Swiss(id) => views.swiss.ui.link(id)
  case PublicSource.Forum(id) => a(href := routes.ForumPost.redirect(id))(trans.web.modForum.txt(), id)
  case PublicSource.Ublog(id) => a(href := routes.Ublog.redirect(id))(trans.web.modUserBlog.txt(), id)
  case PublicSource.Relay(id) =>
    a(href := routes.RelayRound.show("-", "-", id))(trans.web.modBroadcast.txt(), id)

def permissions(u: User)(using Context, Me) =
  ui.permissions(u, lila.security.Permission.categorized)
