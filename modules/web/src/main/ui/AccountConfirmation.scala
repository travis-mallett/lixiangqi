package lila.web
package ui

import play.api.mvc.{ AnyContentAsFormUrlEncoded, Request }
import lila.core.i18n.Translate

import lila.ui.*
import lila.ui.ScalatagsTemplate.{ *, given }

/** A deliberate switch is tied to the account the viewer saw, never to a query parameter. */
object AccountConfirmation:
  private val field = "switchFrom"

  def switchFrom(target: User)(using ctx: Context): Option[Me] = ctx.me.filterNot(_.is(target))

  def accepted(viewer: Option[UserId], target: UserId, request: Request[?]): Boolean =
    request.method == "POST" && viewer.forall: current =>
      current == target || fields(request).get(field).contains(Seq(current.value))

  def hasField(request: Request[?], key: String): Boolean = fields(request).contains(key)

  private def fields(request: Request[?]): Map[String, Seq[String]] = request.body match
    case AnyContentAsFormUrlEncoded(data) => data
    case _ => Map.empty

  private[ui] def actions(current: Me, helpers: Helpers)(using Translate) =
    import helpers.*
    frag(
      p(trans.site.logOut(), " (", current.username, ") → ", trans.site.logInByEmail()),
      form3.actions(
        a(href := routes.Lobby.home)(trans.site.cancel()),
        form3.submit(trans.site.verifyAndContinue(), nameValue = Some(field -> current.userId.value))
      )
    )
