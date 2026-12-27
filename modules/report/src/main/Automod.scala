package lila.report

import com.fasterxml.jackson.databind.{ DeserializationFeature, ObjectMapper }
import play.api.{ ConfigLoader, Configuration }
import play.api.libs.json.*
import play.api.libs.ws.{ StandaloneWSClient, StandaloneWSResponse }
import play.api.libs.ws.JsonBodyWritables.*
import play.api.libs.ws.JsonBodyReadables.*
import scala.util.Try

import lila.common.autoconfig.AutoConfig
import lila.common.config.given
import lila.common.Json.given
import lila.core.config.Secret
import lila.core.data.Text
import lila.core.id.ImageId
import lila.mon.extensions.*
import lila.memo.{ ImageAutomod, ImageAutomodRequest, Dimensions }
import lila.memo.SettingStore.Text.given

final class Automod(
    ws: StandaloneWSClient,
    appConfig: Configuration,
    settingStore: lila.memo.SettingStore.Builder,
    picfitApi: lila.memo.PicfitApi
)(using Executor):

  private val config = appConfig.get[Automod.Config]("automod")

  val imagePromptSetting = settingStore[Text](
    "imageAutomodPrompt",
    text = "Image automod prompt".some,
    default = Text("")
  )

  val imageModelSetting = settingStore[String](
    "imageAutomodModel",
    text = "Image automod model".some,
    default = "Qwen/Qwen2.5-VL-72B-Instruct"
  )

  lila.common.Bus.sub[ImageAutomodRequest]: req =>
    imageFlagReason(req.id, req.dim.some)
      .map: flagged =>
        picfitApi.setAutomod(req.id, ImageAutomod(flagged))

  def text(
      userText: String,
      systemPrompt: Text,
      model: String,
      temperature: Double = 0,
      maxTokens: Int = 4096
  ): Fu[JsObject] =
    List(config.apiKey.value, systemPrompt.value, userText)
      .forall(_.nonEmpty)
      .so:
        val body = Json
          .obj(
            "model" -> model,
            "temperature" -> temperature,
            "max_tokens" -> maxTokens,
            "messages" -> Json.arr(
              Json.obj("role" -> "system", "content" -> systemPrompt.value),
              Json.obj("role" -> "user", "content" -> userText)
            ),
            "reasoning" -> Json.obj("enabled" -> false),
            "response_format" -> Json.obj("type" -> "json_object")
          )
        ws.url(config.url)
          .withHttpHeaders(
            "Authorization" -> s"Bearer ${config.apiKey.value}",
            "Content-Type" -> "application/json"
          )
          .post(body)
          .map(extractJsonFromResponse)
          .flatMap(_.toFuture)

  def markdownImages(markdown: Markdown): Fu[Seq[lila.memo.PicfitImage]] =
    val ids = picfitApi.imageIds(markdown)
    picfitApi
      .byIds(ids)
      .flatMap:
        _.map: pic =>
          if pic.automod.isDefined then fuccess(pic)
          else
            for
              flagged <- imageFlagReason(pic.id, pic.dimensions)
              automod = ImageAutomod(flagged)
              _ <- picfitApi.setAutomod(pic.id, automod)
            yield pic.copy(automod = automod.some)
        .toSeq.parallel

  private def imageFlagReason(id: ImageId, dim: Option[Dimensions]): Fu[Option[String]] =
    val (apiKey, model, prompt) =
      (config.apiKey.value, imageModelSetting.get(), imagePromptSetting.get().value)
    List(apiKey, model, prompt)
      .forall(_.nonEmpty)
      .so:
        val imageUrl = picfitApi.url.automod(id, dim)
        val body = Json
          .obj(
            "model" -> model,
            "temperature" -> 0,
            "messages" -> Json.arr(
              Json.obj(
                "role" -> "user",
                "content" -> Json.arr(
                  Json.obj("type" -> "text", "text" -> prompt),
                  Json.obj("type" -> "image_url", "image_url" -> Json.obj("url" -> imageUrl))
                )
              )
            ),
            "reasoning" -> Json.obj("enabled" -> false),
            "response_format" -> Json.obj("type" -> "json_object")
          )
        ws.url(config.url)
          .withHttpHeaders(
            "Authorization" -> s"Bearer $apiKey",
            "Content-Type" -> "application/json"
          )
          .withRequestTimeout(10.minutes) // I saw it timeout with the default 5min
          .post(body)
          .map(extractJsonFromResponse)
          .flatMap(_.toFuture)
          .prefixFailure(s"Automod image $id request failed")
          .map: res =>
            val flagged = ~res.boolean("flag")
            lila.mon.mod.report.automod.imageFlagged(flagged).increment()
            flagged.option:
              res.str("reason") | "No reason provided"
          .monSuccess(lila.mon.mod.report.automod.imageRequest)
          .recover:
            case err =>
              logger.error(err.getMessage, err)
              none

  private def extractJsonFromResponse(rsp: StandaloneWSResponse): Either[String, JsObject] =
    for
      _ <- Either.cond(rsp.status == 200, (), s"API error ${rsp.status}")
      body <- Try(rsp.body[JsValue]).toEither.left.map(_ => "Invalid response body")
      choices <- (body \ "choices").asOpt[List[JsObject]].toRight("No choices in response")
      best <- choices.headOption.toRight("Empty choices in response")
      msg <- (best \ "message" \ "content").asOpt[String].toRight("Missing response content")
      res <- Automod.extractJsonFromResponse(msg)
    yield res

private object Automod:
  case class Config(val url: String, val apiKey: Secret)
  given ConfigLoader[Config] = AutoConfig.loader[Config]

  // The default Jackson reader accepts a complete first value followed by more input.
  private val reader = new ObjectMapper()
    .registerModule(new play.api.libs.json.jackson.PlayJsonMapperModule(JsonConfig()))
    .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
    .readerFor(classOf[JsValue])
  private val fence = """(?is)```(?:json)?[ \t]*\r?\n(.*)\r?\n```""".r
  private val open = "<think>"
  private val close = "</think>"

  @scala.annotation.tailrec
  private def finalMessage(text: String): Either[String, String] =
    if text.startsWith(open) then
      val end = text.indexOf(close)
      if end < 0 then Left("Truncated reasoning block in LLM response")
      else if text.substring(open.length, end).contains(open) then Left("Nested reasoning in response")
      else finalMessage(text.substring(end + close.length).stripLeading)
    else if text.contains(open) || text.contains(close) then Left("Unexpected reasoning in response")
    else Right(text)

  def extractJsonFromResponse(content: String): Either[String, JsObject] =
    finalMessage(content.strip).flatMap: message =>
      val payload = message match
        case fence(json) => json
        case _ => message
      Try(reader.readValue[JsValue](payload)).toOption
        .collect { case obj: JsObject => obj }
        .toRight("Invalid JSON object in response")
