package lila.web

import lila.common.Sitemap.Entry

object PublicSitemap:
  // Curated, completed landing pages only. No arbitrary searches, game IDs, account pages or empty lessons.
  val core: List[Entry] =
    val translated = List(
      routes.Lobby.home,
      routes.Puzzle.themes,
      routes.Notation.home,
      routes.Learn.jungle,
      routes.Tournament.home,
      routes.Study.allDefault(),
      routes.UserAnalysis.index,
      routes.Editor.index,
      routes.GameCatalog.index,
      routes.Learn.ancientManuals,
      routes.Learn.specialRules,
      routes.Cms.variantHome
    ) ++ List("jieqi", "minixiangqi", "banqi", "manchu", "janggi", "jungle", "threeKingdoms")
      .map(routes.Cms.nativeVariant(_))
    translated.flatMap(call => localized(call.url)) ++
      List(
        "/opening-trainer",
        "/learn",
        "/players",
        "/learn/xiangqi-rankings",
        routes.Main.faq.url,
        "/about",
        "/privacy",
        "/terms-of-service"
      ).map(Entry(_))

  def blog(posts: List[Entry]): List[Entry] =
    if posts.isEmpty then Nil else Entry(routes.Ublog.official().url) :: posts

  // Static content has no trustworthy update timestamp; never use the build time as lastmod.
  def localized(path: String): List[Entry] =
    val alternatives = PageLinks.alternates(path)
    if alternatives.isEmpty then List(Entry(path))
    else alternatives.map((_, url) => Entry(url, alternates = alternatives))
