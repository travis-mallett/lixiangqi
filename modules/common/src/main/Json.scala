package lila.common

import io.mola.galimatias.URL
import play.api.libs.json.{ Json as PlayJson, * }

object Json:

  export scalalib.json.Json.{ *, given }
  export chess.json.Json.given
  export lila.xiangqi.BoundedJson.{ boundedListReads, boundedMapReads, boundedVectorReads }

  def firstErrorSummary(
      errors: collection.Seq[(JsPath, collection.Seq[JsonValidationError])],
      maxLen: Int = 200
  ): String =
    val limit = maxLen.min(256).max(0)
    val summary = errors.headOption.flatMap: (path, details) =>
      details.headOption.map: detail =>
        val field = path.path.headOption.collect { case KeyPathNode(name) => name.take(48) + ": " }
        field.getOrElse("") + detail.message.take(limit)
    summary.getOrElse("Invalid JSON input").take(limit)

  given userStrReads: Reads[UserStr] = Reads
    .of[String]
    .flatMapResult: str =>
      JsResult.fromTry(UserStr.read(str).toTry(s"Invalid username: $str"))

  given Writes[lila.core.relation.Relation] = writeAs(_.isFollow)

  given Writes[PerfKey] = writeAs(PerfKey.value)

  given Writes[URL] = writeAs(_.toString)

  given Writes[lila.core.AccountTitle] = writeAs(_.value)

  given Format[lila.core.playerDirectory.PlayerId] = Format(
    Reads.StringReads.flatMapResult(value =>
      lila.core.playerDirectory.PlayerId
        .parse(value)
        .fold[JsResult[lila.core.playerDirectory.PlayerId]](
          JsError("Invalid Xiangqi player ID")
        )(JsSuccess(_))
    ),
    writeAs(_.value)
  )
  given nativePlayerTitleWrites: Writes[lila.core.playerDirectory.PlayerTitle] = writeAs(_.value)

  given Writes[lila.core.plan.PatronColorResolved] = writeAs(_.value.id)

  given [A: Writes]: OWrites[chess.ByColor[A]] = PlayJson.writes

  given NoJsonHandler[chess.Square] with {}

  import lila.core.LightUser
  given lightUserWrites: OWrites[LightUser] = OWrites(lightUser.write)
  object lightUser:
    def write(u: LightUser): JsObject = writeNoId(u) + ("id" -> JsString(u.id.value))
    def writeNoId(u: LightUser): JsObject = PlayJson
      .obj("name" -> u.name)
      .add("title", u.title)
      .add("flair", u.flair)
      .add("patron", u.isPatron)
      .add("patronColor", u.patronAndColor.map(_.color))
