package lila.security

import play.api.Mode

import lila.core.perm.*
import lila.oauth.{ OAuthScope, TokenScopes }

class PermissionTest extends munit.FunSuite:

  test("Valid permission tree"):
    Permission.all.foreach: p =>
      p.alsoGrants.foreach: child =>
        assert(p.grants(child))

  test("production cookies and moderator tokens require two-factor authentication"):
    val moderator = TokenScopes(List(OAuthScope.Web.Mod))
    List(None, Some(moderator)).foreach: scopes =>
      assert(!SecurityApi.permitsModRoles(Mode.Prod, hasTotp = false, tokenScopes = scopes))
      assert(SecurityApi.permitsModRoles(Mode.Prod, hasTotp = true, tokenScopes = scopes))
      assert(SecurityApi.permitsModRoles(Mode.Dev, hasTotp = false, tokenScopes = scopes))

  test("two-factor authentication never substitutes for the moderation scope"):
    val ordinary = TokenScopes(List(OAuthScope.Mobile.Account))
    List(Mode.Prod, Mode.Dev).foreach: mode =>
      assert(!SecurityApi.permitsModRoles(mode, hasTotp = true, tokenScopes = Some(ordinary)))
