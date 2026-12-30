package lila.bookmark

import java.nio.charset.StandardCharsets.UTF_8
import java.security.MessageDigest

import reactivemongo.api.bson.*
import lila.db.dsl.{ *, given }

case class Target(
    kind: String,
    ref: String,
    fen: Option[String] = None,
    variant: Option[String] = None,
    source: Option[String] = None,
    ply: Option[Int] = None,
    database: Option[String] = None,
    path: Option[String] = None
):
  // Games keep the historical primary key used by game export, round and account rename.
  // Length-prefix each field so arbitrary FEN and catalogue IDs cannot alias one another.
  def id(owner: UserId): String =
    if kind == "game" then s"$ref$owner"
    else
      val fields = List(Some(kind), Some(ref), fen, variant, source, ply.map(_.toString), database)
      // Distinct study lines can transpose into the same position with different notes.
      val data = (fields ++ path.map(Some(_))).map(_.fold("-")(s => s"${s.length}:$s")).mkString
      val digest = MessageDigest.getInstance("SHA-256").digest(data.getBytes(UTF_8))
      s"~${java.util.HexFormat.of.formatHex(digest)}:$owner"

object Target:
  given BSONDocumentHandler[Target] = Macros.handler

case class Preview(
    title: String,
    url: String,
    fen: Option[String] = None,
    variant: Option[String] = None,
    sourceUrl: Option[String] = None
)

case class Bookmark(
    id: String,
    target: Target,
    name: String,
    notes: String,
    folders: List[String],
    savedAt: Instant,
    editedAt: Instant
)

object Bookmark:
  // The original four fields are already a complete game bookmark. Optional metadata
  // is sparse, including on new game saves. Never copy or renumber existing rows.
  def read(doc: Bdoc): Bookmark =
    val saved = doc.getAsTry[Instant]("d").get
    Bookmark(
      doc.getAsTry[String]("_id").get,
      doc.getAsOpt[String]("g").fold(doc.getAsTry[Target]("target").get)(Target("game", _)),
      doc.getAsOpt[String]("name").getOrElse(""),
      doc.getAsOpt[String]("notes").getOrElse(""),
      doc.getAsOpt[List[String]]("folders").getOrElse(Nil),
      saved,
      doc.getAsOpt[Instant]("edited").getOrElse(saved)
    )

  def document(owner: UserId, t: Target, title: String, date: Instant): Bdoc =
    $doc("_id" -> t.id(owner), "u" -> owner, "d" -> date, "title" -> title) ++
      (if t.kind == "game" then $doc("g" -> t.ref) else $doc("target" -> t))

case class Folder(id: String, name: String, description: String)
object Folder:
  given BSONDocumentHandler[Folder] = Macros.handler

case class CollectionPage(items: List[Bookmark], total: Int, all: Int, counts: Map[String, Int])
case class Selection(kind: String, folder: String, q: String, sort: String, page: Int)
