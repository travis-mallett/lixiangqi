package lila.web

object PageLinks:
  // Home has its own published search copy in these languages. Other tools have a smaller translation set.
  private val homepageLanguages =
    List(
      "en",
      "zh",
      "vi",
      "es",
      "de",
      "fr",
      "pt",
      "it",
      "ru",
      "ja",
      "ko",
      "pl",
      "id",
      "tr",
      "nl",
      "sv",
      "nb",
      "uk",
      "ar",
      "fa",
      "el",
      "cs",
      "fi",
      "th",
      "hu",
      "ro"
    )

  // Published rules and courses may have fewer translations than their navigation.
  private val contentTranslations = Map(
    "/variants" -> Nil,
    "/variant/jieqi" -> Nil,
    "/variant/manchu" -> Nil,
    "/variant/janggi" -> Nil,
    "/variant/threeKingdoms" -> Nil,
    "/variant/minixiangqi" -> List("zh-CN", "zh-TW"),
    "/variant/jungle" -> List("zh-CN", "zh-TW"),
    "/learn/jungle" -> List("zh-CN", "vi-VN"),
    "/variant/banqi" -> List("zh-CN", "vi-VN")
  )

  def primaryContentLanguage(path: String, locale: String): Option[String] =
    contentTranslations.get(path).map(locales => if locales.contains(locale) then locale else "en")

  /** These are the published translations we actively surface in search. Other UI languages remain available.
    */
  def alternates(path: String): List[(String, String)] =
    val languages = path.takeWhile(_ != '?') match
      case "/" => homepageLanguages
      case "/learn/ancient-manuals" | "/learn/special-rules" => List("en", "zh")
      case p if contentTranslations.contains(p) =>
        "en" :: contentTranslations(p).map(_.takeWhile(_ != '-')).distinct
      case _ => List("en", "zh", "vi")
    val suffix = if path == "/" then "" else path
    if languages == List("en") then Nil
    else
      ("x-default" -> path) :: languages.map: language =>
        (if language == "zh" then "zh-Hans" else language) -> s"/$language$suffix"

  def alternatesForRequest(path: String, requestPath: String): List[(String, String)] =
    val urls = alternates(path)
    if urls.exists(_._2.takeWhile(_ != '?') == requestPath) then urls else Nil

  export lila.core.data.Url.withoutTracking

  // Keep explicit language URLs self-canonical. The unprefixed URL remains the
  // language-negotiating x-default; cookies must not change its canonical URL.
  def localizedCanonical(basePath: String, requestPath: String): String =
    val path = basePath.takeWhile(_ != '?')
    val query = basePath.drop(path.length)
    val suffix = if path == "/" then "" else path
    val prefix = requestPath.stripSuffix(suffix)
    if requestPath.endsWith(suffix) && prefix.matches("/[a-z]{2,3}") then
      contentTranslations.get(path) match
        case Some(Nil) => basePath
        case Some(locales) if prefix != "/en" && !locales.exists(_.startsWith(prefix.tail + "-")) =>
          s"/en$basePath"
        case _ => requestPath + query
    else basePath
