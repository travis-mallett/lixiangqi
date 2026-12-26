package lila.memo

import org.apache.pekko.stream.scaladsl.Source
import org.apache.pekko.util.ByteString
import play.api.libs.ws.DefaultBodyReadables.*
import play.api.libs.ws.StandaloneWSClient
import play.api.mvc.MultipartFormData
import reactivemongo.api.bson.{ BSONDocumentHandler, BSONDocumentReader, BSONRegex, Macros }
import reactivemongo.core.errors.DatabaseException
import scala.util.matching.Regex.quote
import scalalib.paginator.AdapterLike

import lila.common.Bus
import lila.mon.extensions.*
import lila.core.id.ImageId
import lila.db.dsl.{ *, given }

final class PicfitApi(
    coll: Coll,
    val url: PicfitUrl,
    ws: StandaloneWSClient,
    config: PicfitConfig,
    cloudflareApi: CloudflareApi
)(using Executor, Scheduler):

  import PicfitApi.{ *, given }

  // Serialize replacements of the same profile/cover image so concurrent uploads
  // cannot detach each other's newly recorded reference.
  private val replacements = scalalib.actor.AsyncActorSequencers[String](
    maxSize = Max(8),
    expiration = 5.minutes,
    timeout = 2.minutes,
    name = "picfit.replacement",
    lila.mon.asyncActorMonitor.highCardinality
  )

  // Different references can point to the same content-addressed file.
  private val writes = scalalib.actor.AsyncActorSequencers[ImageId](
    maxSize = Max(16),
    expiration = 5.minutes,
    timeout = 2.minutes,
    name = "picfit.storage",
    lila.mon.asyncActorMonitor.highCardinality
  )

  Bus.sub[lila.core.user.UserDelete](del => deleteByUser(del.id))

  def uploadFile(
      file: FilePart,
      userId: UserId,
      uniqueRef: Option[String] = none,
      meta: Option[form.UploadData] = none,
      requestAutomod: Boolean = true
  ): Fu[PicfitImage] =
    val hash = java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(file.ref.sha256).take(12)
    uploadSource(file, hash, userId, uniqueRef, meta = meta).map: uploaded =>
      if requestAutomod && uploaded.fresh then
        Bus.pub(ImageAutomodRequest(uploaded.image.id, meta.fold(Dimensions.default)(_.dim)))
      uploaded.image

  def addRef(markdown: Markdown, ref: String, context: Option[String] = none): Funit =
    addRef(imageIds(markdown), ref, context)

  def pullRef(ref: String): Funit = pullRefExcept(ref, none)

  private def pullRefExcept(ref: String, keep: Option[ImageId]): Funit =
    if !ref.has(':') then fufail(s"PicfitApi.pullRef cant pull '$ref'")
    else release(coll, ref, keep, picfitServer.delete, (id, op) => writes(id)(op()))

  def forDisplay(id: ImageId)(using me: Me): Fu[Option[PicfitImage]] =
    displayable(coll, id, me.userId)

  def deleteById(id: ImageId): Fu[Option[PicfitImage]] =
    writes(id):
      coll
        .byId[PicfitImage](id)
        .flatMap:
          case None => fuccess(None)
          case Some(pic) => picfitServer.delete(pic) >> coll.delete.one($id(id)).inject(pic.some)

  def setAutomod(id: ImageId, automod: ImageAutomod): Fu[Option[PicfitImage]] =
    val op = automod.flagged match
      case Some(f) => $set("automod.flagged" -> f)
      case _ => $unset("automod.flagged")
    coll
      .findAndUpdate($id(id), op)
      .map(_.result[PicfitImage])

  def imageIds(markdown: Markdown): Seq[ImageId] =
    imageIdRe.findAllMatchIn(markdown.value).map(m => ImageId(m.group(1))).toSeq

  def byIds(ids: Iterable[ImageId]): Fu[Seq[PicfitImage]] = coll.byIds(ids)

  def imageFlagAdapter: AdapterLike[PicfitImage] = new:
    lazy val flagCount = countFlagged
    def nbResults: Fu[Int] = flagCount

    def slice(offset: Int, length: Int): Fu[Seq[PicfitImage]] =
      coll
        .aggregateList(length, _.sec): framework =>
          import framework.*
          Match($doc("automod.flagged" -> $exists(true))) -> List(
            Sort(Descending("createdAt")),
            Skip(offset),
            Limit(length)
          )
        .map: docs =>
          for
            doc <- docs
            image <- doc.asOpt[PicfitImage]
          yield image

  def countFlagged = coll.countSel($doc("automod.flagged" -> $exists(true)))

  private def uploadSource(
      file: FilePart,
      hash: String,
      userId: UserId,
      uniqueRef: Option[String],
      meta: Option[form.UploadData]
  ): Fu[ImageFresh] =
    val validTypes = List(
      "image/webp" -> "webp",
      "image/png" -> "png",
      "image/jpeg" -> "jpg"
    )
    file.contentType
      .flatMap(validTypes.toMap.get)
      .match
        case None =>
          fufail(
            lila.core.lilaism.LilaInvalid(s"File must be one of: ${validTypes.map(_._2).mkString(", ")}")
          )
        case Some(extension) =>
          val image = PicfitImage(
            id = ImageId(s"$hash.$extension"),
            user = userId,
            name = file.filename,
            size = file.fileSize.toInt,
            createdAt = nowInstant,
            // The editor may resize its upload before publishing the first Markdown reference.
            refs = List(uniqueRef.getOrElse(draft(userId))),
            dimensions = meta.map(_.dim),
            context = meta.flatMap(_.context)
          )
          // A metadata row is not proof that the bytes were stored: older failed uploads
          // could leave one behind. Store every explicit upload, including retries, before
          // publishing metadata or replacing a previous image reference.
          def commit =
            commitUpload[ImageFresh](
              picfitServer.store(image, file),
              updateColl(image),
              uniqueRef.so(ref => pullRefExcept(ref, image.id.some)),
              op => writes(image.id)(op())
            )
          uniqueRef.fold(commit)(ref => replacements(ref)(commit))

  private def updateColl(image: PicfitImage): Fu[ImageFresh] =
    coll.insert
      .one(image)
      .inject(ImageFresh(image, true))
      .recoverWith:
        case e: DatabaseException if e.code.contains(11000) =>
          val ref = image.refs.head
          val update =
            if ref == draft(image.user) then
              // A repeated upload of public content does not acquire a permanent draft reference.
              coll.update
                .one(
                  $id(image.id) ++ $doc("refs" -> $doc("$not" -> BSONRegex("^(?!draft:)", ""))),
                  $addToSet("refs" -> ref) ++ $unset("releasing")
                )
                .void
            else attach(image.id, ref, none)
          update.inject(ImageFresh(image, false))

  private def attach(id: ImageId, ref: String, context: Option[String]): Funit =
    val update =
      $addToSet("refs" -> ref) ++ $unset("releasing") ++ context.fold($doc())(ctx => $set("context" -> ctx))
    coll.update.one($id(id), update) >>
      coll.update.one($id(id), $pull("refs" -> BSONRegex("^draft:", ""))).void

  private def addRef(ids: Seq[ImageId], ref: String, context: Option[String]): Funit =
    ids.distinct.toList.sequentiallyVoid(id => writes(id)(attach(id, ref, context)))

  def deleteByUser(userId: UserId): Funit =
    for
      ids <- coll.primitive[ImageId]($doc("user" -> userId), "_id")
      _ <- ids.toList.sequentiallyVoid(deleteById)
    yield ()

  private val imageIdRe =
    raw"""(?i)!\[(?:[^\n\]]*+)\]\(${quote(
        lila.common.url.origin(config.endpointGet).value
      )}[^)\s]+[?&]path=((?:[a-z]\w+:)?[-_a-z0-9]{12}\.\w{3,4})[^)]*\)""".r

  private object picfitServer:

    def store(image: PicfitImage, file: FilePart): Funit =
      val sourcePart = MultipartFormData.FilePart[ByteSource](
        key = "data",
        filename = image.id.value,
        contentType = file.contentType,
        ref = file.ref.source,
        fileSize = file.fileSize,
        dispositionType = file.dispositionType,
        refToBytes = _ => None
      )

      ws.url(s"${config.endpointPost}/upload")
        .post(Source.single(sourcePart))
        .flatMap {
          case res if res.status != 200 =>
            fufail(s"${res.statusText} ${res.body[String].take(200)}")
          case _ =>
            if image.size > 0 then lila.mon.picfit.uploadSize(image.user).record(image.size)
            funit
        }
        .monSuccess(lila.mon.picfit.uploadTime(image.user))

    def delete(image: PicfitImage): Funit =
      ws.url(s"${config.endpointPost}/${image.id}")
        .delete()
        .flatMap: res =>
          if res.status / 100 == 2 then cloudflareApi.purge(image.urls)
          else fufail(s"Picfit deletion returned ${res.status}")

object PicfitApi:
  private def draft(user: UserId) = s"draft:$user"

  private[memo] def displayable(coll: Coll, id: ImageId, user: UserId)(using
      Executor
  ): Fu[Option[PicfitImage]] =
    coll
      .byId[PicfitImage](id)
      .map:
        _.filter: image =>
          val restricted = image.refs.exists: ref =>
            val key = ref.toLowerCase(java.util.Locale.ROOT)
            key.startsWith("title:") || key.startsWith("title-request:") || key.startsWith("title-request.")
          !restricted && image.refs.exists(ref =>
            ref == draft(user) || (!ref.startsWith("draft:") && ref.has(':'))
          )

  private[memo] def release(
      coll: Coll,
      ref: String,
      keep: Option[ImageId],
      remove: PicfitImage => Funit,
      serialize: (ImageId, () => Funit) => Funit
  )(using Executor): Funit =
    val matches =
      $or($doc("refs" -> ref), $doc("releasing" -> ref)) ++ keep.fold($empty)(id => $doc("_id" -> $ne(id)))
    coll
      .primitive[ImageId](matches, "_id")
      .flatMap: ids =>
        ids.toList
          .sequentially: id =>
            serialize(
              id,
              () =>
                // Retain the reference being released until storage confirms deletion, so a retry can find it.
                val pending = $id(id) ++ $doc("releasing" -> ref)
                val unused = pending ++ $doc("refs" -> $doc("$size" -> 0))
                for
                  _ <- coll.update
                    .one($id(id) ++ $doc("refs" -> ref), $pull("refs" -> ref) ++ $set("releasing" -> ref))
                  picture <- coll.one[PicfitImage](unused)
                  _ <- picture match
                    case Some(pic) => remove(pic) >> coll.delete.one(unused).void
                    case None => coll.update.one(pending, $unset("releasing")).void
                yield ()
            ).map(_ => none[Throwable]).recover { case scala.util.control.NonFatal(error) => error.some }
          .flatMap: results =>
            results.flatten.headOption.fold(funit)(error => fufail(error))

  case class ImageFresh(image: PicfitImage, fresh: Boolean)

  private[memo] def commitUpload[A](
      store: => Funit,
      record: => Fu[A],
      releasePrevious: => Funit,
      serialize: (() => Fu[A]) => Fu[A] = (op: () => Fu[A]) => op()
  )(using Executor): Fu[A] =
    for
      result <- serialize(() => store >> record)
      _ <- releasePrevious
    yield result

  private[memo] final class OnNewUrl(coll: Coll)(using Executor):

    private val once = scalalib.cache.OnceEvery.hashCode[(ImageId, Url)](1.day)

    def apply(id: ImageId, u: Url): Unit =
      if once(id, u) then coll.updateUnchecked($id(id), $addToSet("urls" -> u))

  val uploadMaxMb = 6
  val idSep = ':'

  type FilePart = MultipartFormData.FilePart[HashedSource]
  type ByteSource = Source[ByteString, ?]

  private given BSONDocumentHandler[ImageAutomod] = Macros.handler
  private given BSONDocumentHandler[Dimensions] = Macros.handler
  private given BSONDocumentHandler[PicfitImage] = Macros.handler

// from playframework/transport/client/play-ws/src/main/scala/play/api/libs/ws/WSBodyWritables.scala
  import play.api.libs.ws.BodyWritable
  private given bodyWritable: BodyWritable[Source[MultipartFormData.Part[ByteSource], ?]] =
    import play.api.libs.ws.SourceBody
    import play.core.formatters.Multipart
    val boundary = Multipart.randomBoundary()
    val contentType = s"multipart/form-data; boundary=$boundary"
    BodyWritable(b => SourceBody(Multipart.transform(b, boundary)), contentType)

  object form:

    case class UploadData(dim: Dimensions, context: Option[String] = none)

    import play.api.data.Forms.*
    val pixels = number(min = 20, max = 10_000)
    val dimensions = mapping("width" -> pixels, "height" -> pixels)(Dimensions.apply)(unapply)

    val upload = play.api.data.Form[UploadData]:
      mapping(
        "dim" -> dimensions,
        "context" -> optional(text)
      )(UploadData.apply)(unapply)
