package lila.api

import lila.core.config.BaseUrl
import lila.core.security.IsProxy

class AnySearchTest extends munit.FunSuite:
  private val site = BaseUrl("https://lixiangqi.org")
  private def guest(referrer: String, proxy: IsProxy = IsProxy.empty) =
    AnySearch.allowFallback(false, proxy, Some(referrer), site)

  test("only ordinary same-site navigation allows guest fallback searches"):
    assert(guest("https://lixiangqi.org/player"))
    assert(!guest("https://lixiangqi.org.example/player"))
    assert(!guest("https://elsewhere.test/https://lixiangqi.org/player"))
    assert(!guest("http://lixiangqi.org/player"))
    assert(!guest("https://lixiangqi.org/player", IsProxy.server))
    assert(!AnySearch.allowFallback(false, IsProxy.empty, None, site))
    assert(AnySearch.allowFallback(true, IsProxy.server, None, site))
