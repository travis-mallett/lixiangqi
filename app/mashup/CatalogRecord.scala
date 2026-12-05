package lila.app.mashup

import play.api.libs.json.Json

/** The public, unfiltered record header shared with the interactive catalogue. */
final case class CatalogRecord(name: String, games: Int, firstDate: Option[String], lastDate: Option[String])

object CatalogRecord:
  given play.api.libs.json.Reads[CatalogRecord] = Json.reads[CatalogRecord]
