package lila.i18n

import play.api.Mode
import play.api.i18n.Lang

import java.io.ObjectInputStream
import java.util.Map as JMap
import scala.jdk.CollectionConverters.*

import lila.core.i18n.{ I18nKey, defaultLang }

object Registry:

  private val empty: MessageMap = java.util.HashMap[MessageKey, Translation]()
  // English is needed immediately, including for background jobs and API errors.
  private val default = loadSerialized(defaultLang)
  @volatile private var all = Map(defaultLang -> default)

  // A locale still waiting for asynchronous startup is not evidence of missing translations.
  def hasOnlyFallback(lang: Lang, keys: List[I18nKey]): Boolean =
    lang.language != defaultLang.language && keys.nonEmpty &&
      all.get(lang).exists(messages => !keys.exists(key => messages.containsKey(key)))

  private[i18n] def resolve[A](lang: Lang, key: I18nKey)(
      render: (Translation, Lang) => Option[A]
  ): Option[A] =
    def in(locale: Lang) = all.get(locale).flatMap(t => Option(t.get(key))).flatMap(render(_, locale))
    if lang == defaultLang then in(defaultLang) else in(lang).orElse(in(defaultLang))

  def asyncLoadLanguages()(using Executor)(using scheduler: Scheduler, mode: Mode): Unit =
    scheduler.scheduleOnce(2.seconds):
      LangList.popular
        .filterNot(_ == defaultLang)
        .grouped(10)
        .zipWithIndex
        .foreach: (langs, i) =>
          scheduler.scheduleOnce(i.seconds):
            langs.foreach: lang =>
              register(lang, loadSerialized(lang))

  // for tests
  private[i18n] def getAll(lang: Lang): Option[MessageMap] = all.get(lang)
  private[i18n] def syncLoadLanguages(): Unit =
    LangList.popular
      .filterNot(_ == defaultLang)
      .foreach: lang =>
        register(lang, loadSerialized(lang))

  private def register(lang: Lang, translations: MessageMap): Unit = synchronized:
    all = all.updated(lang, translations)

  private def loadSerialized(lang: Lang): MessageMap = try
    val file = s"i18n.${lang.code}.ser"
    val messageMap = lila.common.ClasspathResource.read(getClass.getClassLoader, file): stream =>
      scala.util.Using.resource(ObjectInputStream(stream))(_.readObject().asInstanceOf[JMap[String, Object]])
    messageMap.asScala.toMap
      .map: (key, value) =>
        key -> value.match
          case s: String => singleOrEscaped(s)
          case m: JMap[?, ?] =>
            val plurals = m
              .asInstanceOf[JMap[String, String]]
              .asScala
              .flatMap: (q, i) =>
                I18nQuantity.fromString(q).map(_ -> i)
            Plurals(plurals.toMap)
          case _ => throw Exception(s"i18n oh noes $key: $value")
      .asJava
  catch
    case e: Exception =>
      logger.error(s"Failed to load i18n for ${lang.code}", e)
      empty

  private def singleOrEscaped(s: String) =
    val sb = java.lang.StringBuilder(s.length + 10)

    var dirty = false
    var i = 0
    while i < s.length do
      s.charAt(i) match
        case '<' =>
          sb.append("&lt;")
          dirty = true
        case '>' =>
          sb.append("&gt;")
          dirty = true
        case '&' =>
          sb.append("&amp;")
          dirty = true
        case '"' =>
          sb.append("&quot;")
          dirty = true
        case '\'' =>
          sb.append("&#39;")
          dirty = true
        case '\n' =>
          sb.append("<br>")
          dirty = true
        case '\r' => dirty = true
        case c => sb.append(c)
      i += 1
    if dirty then Escaped(s, sb.toString.replace("\\&quot;", "&quot;"))
    else Simple(s)
