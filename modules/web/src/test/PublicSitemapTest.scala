package lila.web

class PublicSitemapTest extends munit.FunSuite:
  test("only completed landing pages have static sitemap entries"):
    val paths = PublicSitemap.core.map(_.path)
    assertEquals(paths.distinct, paths)
    List(
      "/learn",
      "/variants",
      "/tournament",
      "/study",
      "/opening-trainer",
      "/vi/analysis",
      "/zh/editor",
      "/privacy",
      "/games/database",
      "/zh/learn/special-rules",
      "/zh/training/themes",
      "/zh/variant/banqi"
    )
      .foreach(path => assert(paths.contains(path)))
    List(
      "/zh/learn",
      "/zh/variant/threeKingdoms",
      "/vi/variant/jungle",
      "/vi/variants",
      "/vi/learn/special-rules",
      "/login",
      "/signup",
      "/streak",
      "/storm",
      "/racer",
      "/variant",
      "/zh/variant"
    ).foreach(path => assert(!paths.contains(path)))
    assert(PublicSitemap.core.forall(_.modified.isEmpty))

  test("localized sitemap entries have reciprocal canonical alternatives"):
    val entries = PublicSitemap.localized("/training/anglerHorse")
    assertEquals(
      entries.map(_.path),
      List(
        "/training/anglerHorse",
        "/en/training/anglerHorse",
        "/zh/training/anglerHorse",
        "/vi/training/anglerHorse"
      )
    )
    entries.foreach: entry =>
      assertEquals(entry.alternates.map(_._2), entries.map(_.path))

  test("the sitemap and HTML share the actual translated editions"):
    for entry <- PublicSitemap.core if entry.alternates.nonEmpty do
      val path = entry.alternates.toMap.apply("x-default")
      assertEquals(entry.alternates, PageLinks.alternates(path))
      assert(entry.alternates.exists(_._2 == entry.path))

  test("the official index is submitted only alongside published editions"):
    val post = lila.common.Sitemap.Entry("/@/author/blog/post/Abcd1234")
    assertEquals(PublicSitemap.blog(Nil), Nil)
    assertEquals(PublicSitemap.blog(List(post)).map(_.path), List("/blog/official", post.path))
