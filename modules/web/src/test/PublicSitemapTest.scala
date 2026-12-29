package lila.web

import lila.ui.PageLinks

class PublicSitemapTest extends munit.FunSuite:
  import PublicSitemap.Section
  private val staticEntries = Section.values.toList.flatMap(PublicSitemap.entries(_, Nil, Nil))

  test("only completed landing pages have static sitemap entries"):
    val paths = staticEntries.map(_.path)
    assertEquals(paths.distinct, paths)
    List(
      "/learn",
      "/variants",
      "/tournament",
      "/swiss",
      "/study",
      "/opening-trainer",
      "/vi/analysis",
      "/zh/editor",
      "/privacy",
      "/games/database",
      "/zh/learn/special-rules",
      "/zh/training/themes",
      "/zh/variant/banqi",
      "/zh-TW",
      "/zh-TW/variant/banqi",
      "/zh-TW/training/notation",
      "/vi/learn/ancient-manuals",
      "/zh-TW/opening-trainer",
      "/vi/learn/xiangqi-rankings",
      "/zh/training/map",
      "/zh/learn",
      "/zh/variant/threeKingdoms",
      "/vi/variant/jungle",
      "/vi/variants",
      "/vi/learn/special-rules"
    ).foreach(path => assert(paths.contains(path), path))
    List(
      "/zh-TW/learn",
      "/zh-TW/learn/jungle",
      "/zh-TW/training/map",
      "/ja/learn",
      "/login",
      "/signup",
      "/streak",
      "/storm",
      "/racer",
      "/variant",
      "/zh/variant"
    ).foreach(path => assert(!paths.contains(path)))
    assert(staticEntries.forall(_.modified.isEmpty))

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
    for entry <- staticEntries if entry.alternates.nonEmpty do
      val path = entry.alternates.toMap.apply("x-default")
      assertEquals(entry.alternates, PageLinks.alternates(path))
      assert(entry.alternates.exists(_._2 == entry.path))

  test("the official index is submitted only alongside published editions"):
    val post = lila.common.Sitemap.Entry("/@/author/blog/post/Abcd1234")
    assertEquals(PublicSitemap.entries(Section.Blog, Nil, Nil), Nil)
    val blog = PublicSitemap.entries(Section.Blog, Nil, List(post))
    assertEquals(
      blog.map(_.path),
      List("/blog/official", "/en/blog/official", "/zh/blog/official", "/vi/blog/official", post.path)
    )

  test("section feeds partition the aggregate without mixing training and editorial URLs"):
    val exercise = "/training/anglerHorse"
    val article = lila.common.Sitemap.Entry("/@/writer/blog/article/Abcd1234")
    val sections = Section.values.toList
      .map(s => s -> PublicSitemap.entries(s, List(exercise), List(article)).map(_.path))
      .toMap
    val paths = sections.values.flatten.toList
    assertEquals(paths.distinct.size, paths.size)
    assert(sections(Section.Training).contains("/vi" + exercise))
    assert(sections(Section.Blog).contains(article.path))
    assert(sections(Section.Learn).contains("/training/notation"))
    assert(sections(Section.Variants).contains("/variant/jungle"))
    assert(sections(Section.Core).contains("/"))
