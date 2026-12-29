package lila.web

import lila.ui.PageLinks

class PageLinksTest extends munit.FunSuite:
  test("language URLs remain distinct from the negotiating default"):
    for language <- List("en", "zh", "vi", "zh-TW") do
      assertEquals(PageLinks.localizedCanonical("/", s"/$language"), s"/$language")
      assertEquals(PageLinks.localizedCanonical("/editor", s"/$language/editor"), s"/$language/editor")
    assertEquals(PageLinks.localizedCanonical("/", "/"), "/")
    assertEquals(PageLinks.localizedCanonical("/editor", "/editor"), "/editor")
    assertEquals(PageLinks.localizedCanonical("/training", "/training/next"), "/training")

  test("language canonicals preserve meaningful filters and pagination"):
    val base = "/blog/community?filter=best&page=2"
    assertEquals(PageLinks.localizedCanonical(base, "/de/blog/community"), s"/de$base")
    assertEquals(PageLinks.localizedCanonical(base, "/blog/community"), base)

  test("the main content controls which translations and canonical URLs are advertised"):
    val variants = PageLinks.alternates("/variant/janggi").toMap
    assertEquals(variants("zh-Hans"), "/zh/variant/janggi")
    assertEquals(variants("zh-Hant"), "/zh-TW/variant/janggi")
    assertEquals(variants("vi"), "/vi/variant/janggi")
    assertEquals(variants("en"), "/en/variant/janggi")
    assertEquals(PageLinks.primaryContentLanguage("/variant/jungle", "vi-VN"), Some("vi-VN"))
    assertEquals(PageLinks.primaryContentLanguage("/variant/jungle", "zh-TW"), Some("zh-TW"))
    assertEquals(PageLinks.primaryContentLanguage("/learn", "zh-TW"), Some("en"))
    assertEquals(PageLinks.primaryContentLanguage("/learn", "pt-PT"), Some("en"))
    assertEquals(PageLinks.primaryContentLanguage("/learn", "pt-BR"), Some("pt-BR"))
    assertEquals(PageLinks.primaryContentLanguage("/opening-trainer", "pt-PT"), Some("pt-PT"))
    for page <- List("/learn/ancient-manuals", "/learn/special-rules") do
      assertEquals(PageLinks.primaryContentLanguage(page, "zh-TW"), Some("zh-CN"))
      assert(!PageLinks.alternates(page).toMap.contains("zh-Hant"))
    assertEquals(PageLinks.localizedCanonical("/learn", "/ja/learn"), "/en/learn")
    assertEquals(PageLinks.localizedCanonical("/", "/ast"), "/en")
    for page <- List("/study", "/training", "/training/mix") do
      assertEquals(PageLinks.localizedCanonical(page, s"/mg$page", englishFallback = true), s"/en$page")
      assertEquals(PageLinks.localizedCanonical(page, page, englishFallback = true), page)
      assertEquals(PageLinks.localizedCanonical(page, s"/ja$page"), s"/ja$page")
      assertEquals(PageLinks.alternates(page).size, 4)
    assertEquals(PageLinks.alternatesForRequest("/learn", "/ja/learn"), Nil)
    assertEquals(PageLinks.alternatesForRequest("/learn", "/en/learn"), PageLinks.alternates("/learn"))
    assertEquals(
      PageLinks.localizedCanonical("/learn/ancient-manuals", "/vi/learn/ancient-manuals"),
      "/vi/learn/ancient-manuals"
    )

  test("navigation links use only supported Traditional editions and preserve query strings"):
    import play.api.i18n.Lang
    val traditional = Lang("zh", "TW")
    assertEquals(PageLinks.localize("/", traditional), "/zh-TW")
    assertEquals(PageLinks.localize("/editor", traditional), "/zh-TW/editor")
    assertEquals(PageLinks.localize("/learn", traditional), "/learn")
    assertEquals(PageLinks.localize("/video", traditional), "/video")
    assertEquals(PageLinks.localize("/learn?stage=1", Lang("vi", "VN")), "/vi/learn?stage=1")
    assertEquals(PageLinks.localize("/learn", Lang("ja", "JP")), "/learn")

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
