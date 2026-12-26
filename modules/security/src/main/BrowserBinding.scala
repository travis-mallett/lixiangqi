package lila.security

import play.api.mvc.{ Cookie, DiscardingCookie }

/** Short-lived browser bindings belong only to the HTTPS origin, regardless of socket topology. */
final class BrowserBinding(key: String):
  val name = "__Host-" + key
  def make(value: String): Cookie =
    Cookie(
      name,
      value,
      maxAge = Some(600),
      path = "/",
      domain = None,
      secure = true,
      httpOnly = true,
      sameSite = Some(Cookie.SameSite.Lax)
    )
  def discard = DiscardingCookie(name, path = "/", domain = None, secure = true)
