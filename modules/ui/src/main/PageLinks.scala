package lila.ui

import play.api.i18n.Lang
import lila.core.i18n.hrefLanguage

/** Published main content, independent of the set of languages available for the surrounding UI. Keep links,
  * canonical targets and HTML/XML alternatives on the same edition list.
  */
object PageLinks:
  private val core = List("en", "zh", "vi")
  private val courses = core ++ List(
    "es",
    "de",
    "fr",
    "pt",
    "it",
    "ru",
    "pl",
    "id",
    "tr",
    "nl",
    "nb",
    "uk",
    "ar",
    "fa",
    "el",
    "cs",
    "sr",
    "zu"
  )
  private val withTraditional = courses :+ "zh-TW"
  private val home = withTraditional ++ List("ja", "ko", "sv", "fi", "th", "hu", "ro")

  private def editions(path: String): Option[List[String]] = path match
    case "/" => Some(home)
    case "/opening-trainer" | "/training/notation" | "/analysis" | "/editor" | "/variants" =>
      Some(withTraditional)
    case p if p.startsWith("/variant/") => Some(withTraditional)
    case "/learn" | "/learn/jungle" | "/learn/ancient-manuals" | "/learn/special-rules" |
        "/learn/xiangqi-rankings" | "/training/themes" | "/games/database" =>
      Some(courses)
    case "/training/map" | "/blog/official" => Some(core)
    case _ => None

  private def tag(prefix: String): String = prefix match
    case "zh" => "zh-Hans"
    case "zh-TW" => "zh-Hant"
    case other => other

  private def localized(path: String, prefix: String) =
    if path == "/" then s"/$prefix" else s"/$prefix$path"

  def localize(path: String, lang: Lang): String =
    val prefix = hrefLanguage(lang).value
    // A Traditional reader must never be sent to an explicit Simplified URL.
    val supported = editions(path.takeWhile(_ != '?')).fold(prefix != "zh-TW")(_.contains(prefix))
    if supported then localized(path, prefix) else path

  def primaryContentLanguage(path: String, locale: String): Option[String] =
    val page = path.takeWhile(_ != '?')
    editions(page).map: available =>
      val prefix = if locale == "zh-TW" then locale else locale.takeWhile(_ != '-')
      // /pt serves pt-BR. Negotiated pt-PT has distinct bundles for the home and opening trainer only.
      if locale == "pt-PT" && page != "/" && page != "/opening-trainer" then "en"
      else if available.contains(prefix) then locale
      // These two lessons select the Simplified content by language, independent of the UI script.
      else if prefix == "zh-TW" && (page == "/learn/ancient-manuals" || page == "/learn/special-rules")
      then "zh-CN"
      else "en"

  def alternates(path: String): List[(String, String)] =
    val languages = editions(path.takeWhile(_ != '?')).getOrElse(core)
    ("x-default" -> path) :: languages.map(prefix => tag(prefix) -> localized(path, prefix))

  def alternatesForRequest(path: String, requestPath: String): List[(String, String)] =
    val urls = alternates(path)
    if urls.exists(_._2.takeWhile(_ != '?') == requestPath) then urls else Nil

  export lila.core.data.Url.withoutTracking

  // Unprefixed URLs negotiate language and remain stable regardless of cookies.
  // Consolidate untranslated copies without redirecting away from the reader's UI language.
  def localizedCanonical(basePath: String, requestPath: String, englishFallback: Boolean = false): String =
    val path = basePath.takeWhile(_ != '?')
    val suffix = if path == "/" then "" else path
    val prefix = requestPath.stripSuffix(suffix)
    if requestPath.endsWith(suffix) && prefix.matches("/(?:[a-z]{2,3}|zh-TW)") then
      if englishFallback || editions(path).exists(!_.contains(prefix.tail)) then localized(basePath, "en")
      else requestPath + basePath.drop(path.length)
    else basePath
