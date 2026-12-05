package lila.web

class PageLinksTest extends munit.FunSuite:
  test("language URLs remain distinct from the negotiating default"):
    for language <- List("en", "zh", "vi", "ast") do
      assertEquals(PageLinks.localizedCanonical("/", s"/$language"), s"/$language")
      assertEquals(PageLinks.localizedCanonical("/editor", s"/$language/editor"), s"/$language/editor")
    assertEquals(PageLinks.localizedCanonical("/", "/"), "/")
    assertEquals(PageLinks.localizedCanonical("/editor", "/editor"), "/editor")
    assertEquals(PageLinks.localizedCanonical("/training", "/training/next"), "/training")

  test("language canonicals preserve meaningful filters and pagination"):
    val base = "/blog/community?filter=best&page=2"
    assertEquals(PageLinks.localizedCanonical(base, "/de/blog/community"), s"/de$base")
    assertEquals(PageLinks.localizedCanonical(base, "/blog/community"), base)

  test("rule pages publish only languages that translate the rules themselves"):
    assertEquals(PageLinks.alternates("/variant/janggi"), Nil)
    assertEquals(PageLinks.localizedCanonical("/variant/janggi", "/en/variant/janggi"), "/variant/janggi")
    assertEquals(PageLinks.alternates("/variant/jungle").map(_._1), List("x-default", "en", "zh-Hans"))
    assertEquals(PageLinks.localizedCanonical("/variant/jungle", "/vi/variant/jungle"), "/en/variant/jungle")
    assertEquals(PageLinks.primaryContentLanguage("/variant/jungle", "vi-VN"), Some("en"))
    assertEquals(PageLinks.primaryContentLanguage("/variant/jungle", "zh-TW"), Some("zh-TW"))
    assertEquals(PageLinks.primaryContentLanguage("/variant/banqi", "zh-TW"), Some("en"))
    assertEquals(PageLinks.alternatesForRequest("/variant/jungle", "/vi/variant/jungle"), Nil)

  test("tracking identifiers cannot create canonical duplicates or alter encoded application values"):
    assertEquals(PageLinks.withoutTracking("/about?utm_source=external-site&FbClId=123"), "/about")
    assertEquals(
      PageLinks.withoutTracking("/players?q=Hu%20Ronghua&order=name&gclid=a-b.c&q=a%26b"),
      "/players?q=Hu%20Ronghua&order=name&q=a%26b"
    )
    assertEquals(
      PageLinks.withoutTracking("/games?game=utm_source%3D1&view="),
      "/games?game=utm_source%3D1&view="
    )
