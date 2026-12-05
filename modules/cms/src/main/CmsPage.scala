package lila.cms

import reactivemongo.api.bson.Macros.Annotations.Key

import scalalib.model.Language
import lila.core.id.{ CmsPageId, CmsPageKey }

case class CmsPage(
    @Key("_id") id: CmsPageId,
    key: CmsPageKey,
    title: String,
    markdown: Markdown,
    language: Language,
    live: Boolean,
    canonicalPath: Option[String],
    by: UserId,
    at: Instant
):
  override def toString = s"CmsPage($id, $key, $language, $title)"

object CmsPage:

  private[cms] def preferredLanguages(
      requested: Option[Language],
      negotiated: => List[Language]
  ): List[Language] =
    (requested.fold(negotiated)(List(_)) :+ lila.core.i18n.defaultLanguage).distinct

  private[cms] def select(
      key: CmsPageKey,
      languages: List[Language],
      stored: List[CmsPage],
      canPreview: Boolean
  ): Option[CmsPage] =
    val readable = languages.collectFirstSome: language =>
      stored.find(p => p.language == language && (p.live || canPreview))
    readable.orElse(CmsPageDefaults.get(key)).orElse(CmsRecoveredPageDefaults.get(key))

  opaque type Key = String
  object Key extends OpaqueString[Key]

  case class Render(page: CmsPage, html: Html):
    export page.*

  case class RenderOpt(key: CmsPageKey, render: Option[Render])
