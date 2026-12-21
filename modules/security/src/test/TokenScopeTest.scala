package lila.oauth

import lila.core.net.Origin

class TokenScopeTest extends munit.FunSuite:
  test("only existing adult mobile permissions imply the previously bundled notes feature"):
    val adult = TokenScopes(List(OAuthScope.Mobile.Inbox, OAuthScope.Mobile.Account))
    val inbox = TokenScopes(List(OAuthScope.Mobile.Inbox))
    val kids = TokenScopes(List(OAuthScope.Kid.Enable, OAuthScope.Puzzle.Read))
    val app = Some(Origin("org.lixiangqi.mobile://"))
    assert(AccessToken.effectiveScopes(app, adult).has(_.Note.Write))
    assertEquals(AccessToken.effectiveScopes(app, inbox), inbox)
    assertEquals(AccessToken.effectiveScopes(app, kids), kids)
    assertEquals(AccessToken.effectiveScopes(None, adult), adult)
    assertEquals(AccessToken.effectiveScopes(Some(Origin("https://example.org")), adult), adult)
    assert(!EndpointScopes(List(OAuthScope.Note.Write)).compatible(inbox))
    assert(!EndpointScopes(List(OAuthScope.Tournament.Read)).compatible(kids))
