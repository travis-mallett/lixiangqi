package lila.web

import lila.ui.PageLinks

import lila.common.Sitemap.Entry

object PublicSitemap:
  // The aggregate is consumed by deployment and publishing checks. Section feeds
  // expose the same canonical entries for independent coverage reports.
  enum Section(val key: String):
    case Core extends Section("core")
    case Learn extends Section("learn")
    case Training extends Section("training")
    case Variants extends Section("variants")
    case Blog extends Section("blog")

    def fileName = s"sitemap-$key.xml"
    def path = routes.Main.sitemapSection(fileName).url

  import Section.*

  private val core = List(
    routes.Lobby.home,
    routes.Tournament.home,
    routes.Swiss.home,
    routes.Study.allDefault(),
    routes.UserAnalysis.index,
    routes.Editor.index,
    routes.GameCatalog.index,
    routes.OpeningTrainer.home
  ).flatMap(call => localized(call.url)) ++
    List("/players", routes.Main.faq.url, "/about", "/privacy", "/terms-of-service")
      .map(Entry(_))

  private val learn = List(
    routes.Learn.index,
    routes.Learn.xiangqiRankings,
    routes.Notation.home,
    routes.Learn.jungle,
    routes.Learn.ancientManuals,
    routes.Learn.specialRules
  ).flatMap(call => localized(call.url))

  private val variants = (routes.Cms.variantHome ::
    List("jieqi", "minixiangqi", "banqi", "manchu", "janggi", "jungle", "threeKingdoms")
      .map(routes.Cms.nativeVariant(_))).flatMap(call => localized(call.url))

  def entries(section: Section, themes: List[String], posts: List[Entry]): List[Entry] = section match
    case Core => core
    case Learn => learn
    case Variants => variants
    case Training => (routes.Puzzle.course.url :: routes.Puzzle.themes.url :: themes).flatMap(localized)
    case Blog => if posts.isEmpty then Nil else localized(routes.Ublog.official().url) ++ posts

  def localized(path: String): List[Entry] =
    val alternatives = PageLinks.alternates(path)
    if alternatives.isEmpty then List(Entry(path))
    else alternatives.map((_, url) => Entry(url, alternates = alternatives))
