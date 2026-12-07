package lila.common

class SitemapTest extends munit.FunSuite:
  test("XML escapes URLs and uses only supplied modification dates"):
    val xml = Sitemap.render(
      List(
        Sitemap.Entry(
          "/blog/community?filter=best&page=2",
          alternates = List("en" -> "/blog/community?filter=best&page=2")
        )
      ),
      "https://example.org"
    )
    assert(xml.contains("filter=best&amp;page=2"))
    assert(!xml.contains("<lastmod>"))

  test("reject duplicate and foreign URLs"):
    intercept[IllegalArgumentException]:
      Sitemap.render(List(Sitemap.Entry("/"), Sitemap.Entry("/")), "https://example.org")
    intercept[IllegalArgumentException]:
      Sitemap.render(List(Sitemap.Entry("//elsewhere.example/")), "https://example.org")

  test("reject fragments and incomplete or ambiguous alternate groups"):
    val links = List("en" -> "/en", "vi" -> "/vi")
    val english = Sitemap.Entry("/en", alternates = links)
    val vietnamese = Sitemap.Entry("/vi", alternates = links.reverse)
    val origin = "https://example.org"
    assert(Sitemap.render(List(english, vietnamese), origin).contains("hreflang="))
    for entries <- List(
        List(Sitemap.Entry("/learn#/1")),
        List(english),
        List(english, Sitemap.Entry("/vi")),
        List(english.copy(alternates = links ++ links), vietnamese),
        List(Sitemap.Entry("/", alternates = links), english, vietnamese)
      )
    do intercept[IllegalArgumentException](Sitemap.render(entries, origin))
