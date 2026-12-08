package lila.relay
package ui

import lila.ui.*
import lila.ui.ScalatagsTemplate.{ *, given }
import lila.core.LightUser

final class RelayMenuUi(helpers: Helpers):
  import helpers.{ *, given }
  import trans.broadcast as trc

  def apply(menu: String, by: Option[LightUser] = none)(using ctx: Context): Tag =
    lila.ui.bits.pageMenuSubnav(
      a(href := routes.RelayTour.index(), cls := menu.activeO("index"))(trc.broadcasts()),
      ctx.me.map: me =>
        a(
          href := routes.RelayTour.by(me.username, 1),
          cls := (menu == "new" || by.exists(_.is(me))).option("active")
        ):
          trc.myBroadcasts()
      ,
      by.filterNot(ctx.is)
        .map: user =>
          a(href := routes.RelayTour.by(user.name, 1), cls := "active")(
            user.name,
            " ",
            trc.broadcasts()
          ),
      a(href := routes.RelayTour.pager("subscribed"), cls := menu.activeO("subscribed"))(
        trc.subscribedBroadcasts()
      ),
      a(href := routes.RelayTour.calendar, cls := menu.activeO("calendar"))(trc.broadcastCalendar()),
      a(href := routes.RelayTour.help, cls := menu.activeO("help"))(trc.aboutBroadcasts()),
      a(href := routes.RelayTour.app, cls := menu.activeO("app"))(trans.web.relayBroadcasterApp.txt()),
      Granter
        .opt(_.StudyAdmin)
        .option:
          frag(
            div(cls := "sep"),
            a(href := routes.RelayTour.pager("all-private"), cls := menu.activeO("allPrivate"))(
              trans.web.relayPrivateBroadcasts.txt()
            ),
            a(href := routes.RelayTour.pager("non-official"), cls := menu.activeO("nonOfficial"))(
              trans.web.relayNonOfficialBroadcasts.txt()
            )
          )
      ,
      div(cls := "sep"),
      a(cls := menu.active("players"), href := routes.PlayerDirectory.index())(trc.directoryPlayers()),
      a(cls := menu.active("federations"), href := routes.PlayerDirectory.federations(1))(
        trc.playerFederations()
      )
    )
