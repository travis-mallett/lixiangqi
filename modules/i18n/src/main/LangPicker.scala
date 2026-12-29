package lila.i18n

import play.api.i18n.Lang
import play.api.mvc.RequestHeader
import scalalib.model.{ Language, LangTag }

import lila.core.i18n.{
  toLanguage,
  defaultLang,
  defaultLanguage,
  hrefLanguage,
  playAcceptLanguages as acceptLanguages
}

object LangPicker extends lila.core.i18n.LangPicker:

  def apply(req: RequestHeader, userLang: Option[LangTag] = None): Lang =
    userLang
      .orElse(LangTag.from(req.session.get("lang")))
      .flatMap(toLang)
      .flatMap(findCloser)
      .orElse(bestFromRequestHeaders(req))
      .getOrElse(defaultLang)

  def bestFromRequestHeaders(req: RequestHeader): Option[Lang] =
    acceptLanguages(req).collectFirstSome(findCloser)

  def allFromRequestHeaders(req: RequestHeader): List[Lang] = {
    acceptLanguages(req).flatMap(findCloser) ++
      acceptLanguages(req).flatMap(lang => ~byCountry.get(lang.country))
  }.distinct.toList

  def byStr(str: String): Option[Lang] =
    Lang.get(str).flatMap(findCloser)

  def byStrOrDefault(str: Option[String]): Lang =
    str.flatMap(byStr) | defaultLang

  def sortFor(langs: List[Lang], req: RequestHeader): List[Lang] =
    val mine = allFromRequestHeaders(req).zipWithIndex.toMap
    langs.sortBy { mine.getOrElse(_, Int.MaxValue) }

  def preferedLanguages(req: RequestHeader, prefLang: Lang): List[Language] = {
    toLanguage(prefLang) +: acceptLanguages(req).map(toLanguage)
  }.distinct.view.filter(LangList.popularLanguages.contains).toList

  def pickBestOf(
      candidates: Set[Language]
  )(req: RequestHeader, userLang: Option[String] = None): Option[Language] =
    userLang
      .flatMap(Lang.get)
      .map(toLanguage)
      .filter(candidates.contains)
      .orElse:
        acceptLanguages(req)
          .map(toLanguage)
          .collectFirst:
            case l if candidates.contains(l) => l
      .orElse(candidates.contains(defaultLanguage).option(defaultLanguage))

  private val defaultByLanguage: Map[String, Lang] =
    LangList.all.keys
      .foldLeft(Map.empty[String, Lang]): (acc, lang) =>
        acc + (lang.language -> lang)
      .++(LangList.defaultRegions)

  private val byCountry: Map[String, List[Lang]] =
    LangList.all.keys.toList.groupBy(_.country)

  def findCloser(to: Lang): Option[Lang] =
    if to.language == "zh" then
      val traditional = to.locale.getScript match
        case "Hant" => true
        case "Hans" => false
        case _ => Set("TW", "HK", "MO").contains(to.country)
      Some(Lang("zh", if traditional then "TW" else "CN"))
    else if LangList.all.keySet contains to then Some(to)
    else defaultByLanguage.get(to.language).orElse(lichessCodes.get(to.language))

  // An explicit language URL must not depend on the visitor's Accept-Language.
  def byHref(language: Language): ByHref =
    Lang.get(language.value).flatMap(findCloser) match
      case Some(lang) if hrefLanguage(lang) == language =>
        ByHref.Found(lang)
      case Some(lang) => ByHref.Redir(lang)
      case None => ByHref.NotFound

  enum ByHref:
    case Found(lang: Lang)
    case Redir(lang: Lang)
    case NotFound
