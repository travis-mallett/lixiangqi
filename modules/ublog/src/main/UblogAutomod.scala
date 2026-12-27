package lila.ublog

import play.api.libs.json.*

import lila.common.CryptoHash
import lila.core.data.Text
import lila.core.ublog.Quality
import lila.memo.SettingStore
import lila.memo.SettingStore.Text.given
import lila.report.Automod
import lila.mon.extensions.*

// see also:
//   file://./../../../../bin/ublog-automod.mjs
//   file://./../../../../../sysadmin/prompts/ublog-system-prompt.txt

object UblogAutomod:

  private val schemaVersion = 1

  case class Assessment(
      quality: Quality,
      flagged: Option[String] = none,
      commercial: Option[String] = none,
      evergreen: Option[Boolean] = none,
      hash: Option[String] = none,
      lockedBy: Option[UserId] = none,
      version: Int = schemaVersion
  ):
    def withImageFlags(flags: Seq[String]): Assessment =
      val notes = (flagged ++ flags).filter(_.nonEmpty)
      copy(flagged = Option.when(notes.nonEmpty)(notes.mkString(", ")))

    def updateByLLM(llm: Assessment): Assessment =
      if lockedBy.isDefined then
        copy(
          flagged = flagged.filter(_.nonEmpty).orElse(llm.flagged),
          commercial = commercial.orElse(llm.commercial)
        )
      else llm

  private case class FuzzyResult(
      quality: String,
      flagged: Option[JsValue],
      commercial: Option[JsValue],
      evergreen: Option[JsValue]
  )
  private given Reads[FuzzyResult] = Json.reads[FuzzyResult]

  private[ublog] def normalize(rsp: JsObject): Option[Assessment] =
    rsp
      .asOpt[FuzzyResult]
      .flatMap: res =>
        Quality
          .fromName(res.quality.trim.toLowerCase(java.util.Locale.ROOT))
          .map: q =>
            import Quality.*
            Assessment(
              quality = q,
              evergreen = if q == good || q == great then res.evergreen.flatMap(asBoolean) else none,
              flagged = fixString(res.flagged),
              commercial = if q != spam then fixString(res.commercial) else none
            )

  private def asBoolean(value: JsValue): Option[Boolean] = value match
    case JsBoolean(v) => Some(v)
    case JsString(s) => s.trim.toBooleanOption
    case _ => None

  private def fixString(field: Option[JsValue]): Option[String] =
    val isBad = (v: String) => Set("none", "false", "").exists(_.equalsIgnoreCase(v))
    field match
      case Some(JsString(value)) => value.trim().some.filterNot(isBad)
      case _ => none

private final class UblogAutomod(
    automod: lila.report.Automod,
    settingStore: lila.memo.SettingStore.Builder,
    picfitApi: lila.memo.PicfitApi
)(using Executor):

  import UblogAutomod.*

  val promptSetting = settingStore[Text](
    "ublogAutomodPrompt",
    text = "Ublog automod prompt".some,
    default = Text(""),
    _.ModerateBlog
  )

  val modelSetting = settingStore[String](
    "ublogAutomodModel",
    text = "Ublog automod model".some,
    default = "Qwen/Qwen3-235B-A22B-Thinking-2507",
    _.ModerateBlog
  )

  private[ublog] def apply(post: UblogPost, temperature: Double = 0): Fu[Option[Assessment]] = post.live.so:
    val assessImages = automod.markdownImages:
      val mainImageAsMarkdown = post.image.so(i => s"![](${picfitApi.url.automod(i.id, none)})\n")
      Markdown(
        mainImageAsMarkdown + (post.markdown :: post.translations.flatMap(_.published).map(_.markdown))
          .mkString("\n")
      )
    val assessText =
      val userText = post.moderationText // match bin/ublog-automod.mjs hash
      automod
        .text(
          userText = userText,
          systemPrompt = promptSetting.get(),
          model = modelSetting.get(),
          temperature = temperature
        )
        .map: res =>
          normalize(res).so: res =>
            lila.mon.ublog.automod.quality(res.quality.toString).increment()
            lila.mon.ublog.automod.flagged(res.flagged.isDefined).increment()
            res
              .copy(hash = CryptoHash.sha256(userText).take(12).some)
              .some // match bin/ublog-automod.mjs hash
        .monSuccess(lila.mon.ublog.automod.request)
    assessImages
      .zip(assessText)
      .map: (imgs, text) =>
        val flags = imgs.flatMap(_.automod).flatMap(_.flagged)
        text.map(_.withImageFlags(flags))
