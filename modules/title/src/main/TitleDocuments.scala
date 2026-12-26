package lila.title

import reactivemongo.api.bson.{ BSONBinary, Subtype }

import lila.core.id.TitleRequestId
import lila.core.perm.Granter
import lila.db.dsl.{ *, given }
import TitleRequest.Tag

// The private request owns the bytes. Cancellation and replacement are single-document writes.
final class TitleDocuments private[title] (coll: Coll)(using Executor):
  private[title] val metadata = $doc("idDocument.bytes" -> false, "selfie.bytes" -> false)

  private[title] def owned(id: TitleRequestId)(using me: Me) = $id(id) ++ $doc("userId" -> me.userId)

  private[title] def readable(id: TitleRequestId)(using Me) =
    if Granter(_.TitleRequest) then $id(id) else owned(id)

  def read(id: TitleRequestId, tag: Tag)(using Me): Fu[Option[Array[Byte]]] =
    coll
      .one[Bdoc](readable(id), $doc(s"$tag.bytes" -> true))
      .map:
        _.flatMap(_.child(tag.toString)).flatMap(_.getAsOpt[BSONBinary]("bytes")).map(_.byteArray)

  def upload(id: TitleRequestId, tag: Tag, input: Array[Byte])(using Me): Funit =
    DocumentImage.normalize(input) match
      case None => fufail(lila.core.lilaism.LilaInvalid("Invalid or oversized image"))
      case Some(bytes) =>
        val picture = $doc("at" -> nowInstant, "bytes" -> BSONBinary(bytes, Subtype.GenericBinarySubtype))
        coll.update.one(owned(id), $set(tag.toString -> picture)).void

  def delete(id: TitleRequestId, tag: Tag)(using Me): Funit =
    coll.update.one(owned(id), $unset(tag.toString)).void

  private[title] def cancel(id: TitleRequestId)(using Me): Funit =
    coll.delete.one(owned(id)).void

  private[title] def erase(event: lila.core.user.UserDelete): Funit =
    coll.update.one($doc("userId" -> event.id), $unset("idDocument", "selfie"), multi = true).void

  private[title] def expire(cutoff: Instant): Funit =
    Tag.values.toList.sequentiallyVoid: tag =>
      // A new upload on an old application must survive a concurrent sweep.
      coll.update
        .one(
          $doc("history.0.at" -> $lt(cutoff), s"$tag.at" -> $lt(cutoff)),
          $unset(tag.toString),
          multi = true
        )
        .void
