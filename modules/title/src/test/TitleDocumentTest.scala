package lila.title

import java.awt.image.BufferedImage
import java.io.{ ByteArrayInputStream, ByteArrayOutputStream }
import javax.imageio.ImageIO
import scala.concurrent.Await
import reactivemongo.api.AsyncDriver

import lila.core.AccountTitle
import lila.core.id.TitleRequestId
import lila.core.perm.Permission
import lila.core.user.{ Count, KidMode, Plan, UserEnabled, UserDelete }
import lila.db.dsl.{ *, given }
import TitleRequest.Tag

class TitleDocumentTest extends munit.FunSuite:
  private given Executor = scala.concurrent.ExecutionContext.global
  private def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)

  private val applicant = User(
    UserId("applicant"),
    UserName("Applicant"),
    Count(0, 0, 0, 0, 0),
    UserEnabled.Yes,
    Nil,
    playTime = None,
    createdAt = nowInstant,
    seenAt = None,
    kid = KidMode.No,
    lang = None,
    plan = Plan(0, false, false, None),
    hasEmail = true
  )
  private val owner = Me(applicant)
  private def staff(p: Permission) = Me(applicant.copy(id = UserId("staff"), roles = List(p.dbKey)))
  private val id = TitleRequestId("legacy")
  private def raster(format: String) =
    val data = new ByteArrayOutputStream()
    assert(ImageIO.write(new BufferedImage(12, 8, BufferedImage.TYPE_INT_RGB), format, data))
    data.toByteArray

  test("new request IDs have ample length and do not repeat"):
    val form = TitleRequest.FormData("Example", AccountTitle("GM"), None, None, false, false, None)
    val ids = List.fill(256)(TitleRequest.make(applicant.id, form).id.value)
    assert(ids.forall(_.length >= 16))
    assertEquals(ids.distinct.size, ids.size)

  test("normalize by decoded format, apply camera orientation and discard EXIF GPS metadata"):
    val jpeg = raster("jpeg")
    // Little endian TIFF with orientation 6 and a GPS IFD containing a latitude reference.
    val exif = java.util.HexFormat.of.parseHex(
      "45786966000049492a0008000000020012010300010000000600000025880400010000002600000000000000" +
        "010001000200020000004e00000000000000"
    )
    val tagged = jpeg.take(2) ++ Array[Byte](-1, -31, 0, (exif.length + 2).toByte) ++ exif ++ jpeg.drop(2)
    val result = DocumentImage.normalize(tagged).get
    val decoded = ImageIO.read(new ByteArrayInputStream(result))
    assertEquals((decoded.getWidth, decoded.getHeight), (8, 12))
    assert(!result.containsSlice("Exif".getBytes(java.nio.charset.StandardCharsets.US_ASCII)))
    assert(DocumentImage.normalize(raster("png")).isDefined)
    assert(DocumentImage.normalize("not a picture".getBytes(java.nio.charset.StandardCharsets.UTF_8)).isEmpty)
    assert(DocumentImage.normalize(jpeg.take(14)).isEmpty)
    assert(DocumentImage.normalize(Array.fill[Byte](DocumentImage.maxBytes + 1)(0)).isEmpty)
    val huge = jpeg.clone()
    val frame = huge.indexOfSlice(Array[Byte](-1, -64))
    assert(frame > 0)
    Array[Byte](0x20, 0, 0x20, 0).copyToArray(huge, frame + 5)
    assert(DocumentImage.normalize(huge).isEmpty)

  test("only owners can change documents, review is permission based and erasure is atomic"):
    val uri = sys.env.get("LIXIANGQI_MEDIA_REPLICA_URI")
    assume(uri.isDefined)
    val driver = new AsyncDriver()
    try
      val connection = waitFor(driver.connect(uri.get))
      val db =
        waitFor(connection.database("title_test_" + java.util.UUID.randomUUID().toString.replace("-", "")))
      try
        val coll = db.collection[Coll]("title_request")
        val documents = new TitleDocuments(coll)
        val old = nowInstant.minusDays(32)
        def create() = waitFor(
          coll.insert.one($id(id) ++ $doc("userId" -> applicant.id, "history" -> List($doc("at" -> old))))
        )
        def upload() = Tag.values.foreach(t => waitFor(documents.upload(id, t, raster("png"))(using owner)))
        def read(me: Me, tag: Tag = Tag.idDocument) = waitFor(documents.read(id, tag)(using me)).map(_.toList)
        create()
        upload()
        val original = read(owner)
        assert(original.nonEmpty)
        assertEquals(read(staff(Permission.Admin)), None)
        assertEquals(read(staff(Permission.TitleRequest)), original)
        assertEquals(read(staff(Permission.SuperAdmin)), original)
        for other <- List(staff(Permission.TitleRequest), staff(Permission.Admin)) do
          assert(!waitFor(coll.exists(documents.owned(id)(using other))))
          waitFor(documents.delete(id, Tag.idDocument)(using other))
          waitFor(documents.cancel(id)(using other))
          assertEquals(read(owner), original)
        val meta = waitFor(coll.one[Bdoc]($id(id), documents.metadata)).get
        assert(meta.child("idDocument").exists(p => p.contains("at") && !p.contains("bytes")))
        waitFor(documents.expire(nowInstant.minusDays(31)))
        assertEquals(read(owner), original)
        waitFor(coll.update.one($id(id), $set("idDocument.at" -> old, "selfie.at" -> old)))
        waitFor(documents.expire(nowInstant.minusDays(31)))
        assert(Tag.values.forall(t => read(owner, t).isEmpty))
        upload()
        waitFor(documents.erase(UserDelete(applicant)))
        assert(!waitFor(coll.exists($id(id))))
        assert(Tag.values.forall(t => read(owner, t).isEmpty))
        create()
        upload()
        waitFor(documents.cancel(id)(using owner))
        assert(!waitFor(coll.exists($id(id))))
        assert(Tag.values.forall(t => read(owner, t).isEmpty))
        assert(Tag.parse("selfie.at").isEmpty)
      finally waitFor(db.drop())
    finally waitFor(driver.close())
