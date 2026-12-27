package lila.ublog

import play.api.libs.json.Json
import reactivemongo.api.bson.{ BSONBoolean, BSONDocument, BSONInteger, BSONNull, BSONString }
import scalalib.model.Language
import lila.core.id.ImageId
import lila.core.ublog.Quality
import lila.ublog.UblogAutomod.Assessment

class UblogAutomodTest extends munit.FunSuite:
  private val previous = Assessment(Quality.great, evergreen = Some(true), hash = Some("before"))
  private val revised = Assessment(Quality.spam, flagged = Some("review"), hash = Some("after"))

  test("an unlocked assessment reflects the latest published edition in either direction"):
    assertEquals(previous.updateByLLM(revised), revised)
    assertEquals(revised.updateByLLM(previous), previous)

  test("a moderator lock preserves the decision and existing notes"):
    val locked = previous.copy(lockedBy = Some(UserId("moderator")), commercial = Some("existing"))
    val update = revised.copy(commercial = Some("changed"))
    assertEquals(locked.updateByLLM(update), locked.copy(flagged = revised.flagged))

  test("optional fields preserve unknown values and explicit decisions"):
    List("good", " Good ", "GOOD").foreach: label =>
      val score = Assessment(Quality.good)
      assertEquals(UblogAutomod.normalize(Json.obj("quality" -> label)), Some(score))
      assertEquals(
        UblogAutomod.normalize(Json.obj("quality" -> label, "evergreen" -> " TRUE ", "flagged" -> "none")),
        Some(score.copy(evergreen = Some(true)))
      )
      assertEquals(
        UblogAutomod.normalize(Json.obj("quality" -> label, "evergreen" -> false)),
        Some(score.copy(evergreen = Some(false)))
      )
    assertEquals(UblogAutomod.normalize(Json.obj("quality" -> "unknown")), None)

  test("an unflagged response leaves room for a later safety note"):
    assertEquals(previous.withImageFlags(Nil), previous)
    assertEquals(revised.withImageFlags(List("image")).flagged, Some("review, image"))
    val locked = previous.copy(lockedBy = Some(UserId("moderator")))
    assertEquals(locked.updateByLLM(previous.withImageFlags(Nil)), locked)
    assertEquals(locked.copy(flagged = Some("")).updateByLLM(revised), locked.copy(flagged = revised.flagged))

  private def post = UblogPost(
    id = UblogPostId("Example1"),
    blog = UblogBlog.Id.User(UserId("author")),
    title = "Title",
    intro = "Intro",
    markdown = Markdown("Body"),
    language = Language("en"),
    image = Some(UblogImage(ImageId("cover"))),
    topics = Nil,
    live = true,
    discuss = None,
    sticky = None,
    ads = None,
    created = UblogPost.Recorded(UserId("author"), nowInstant),
    updated = None,
    lived = None,
    featured = None,
    likes = UblogPost.Likes(0),
    views = UblogPost.Views(0),
    similar = None,
    automod = Some(previous.copy(flagged = Some("note")))
  )

  test("a source edit cannot replace a concurrent moderation decision or a translation"):
    val fields = UblogBsonHandlers.sourceUpdate(post).getAsOpt[BSONDocument]("$set").get
    assertEquals(fields.get("title"), Some(BSONString("Title")))
    assertEquals(fields.get("translations"), None)
    assertEquals(fields.get("automod"), None)

  test("live writes guard publication, the cover and all assessment fields without relying on BSON order"):
    val selector = UblogBsonHandlers.automodSelector(post)
    assertEquals(selector.get("live"), Some(BSONBoolean(true)))
    assertEquals(selector.get("image.id"), Some(BSONString("cover")))
    assertEquals(selector.get("automod"), None)
    assertEquals(selector.get("automod.quality"), Some(BSONInteger(Quality.great.ordinal)))
    assertEquals(selector.get("automod.version"), Some(BSONInteger(previous.version)))
    assertEquals(selector.get("automod.flagged"), Some(BSONString("note")))
    assertEquals(selector.get("automod.hash"), Some(BSONString("before")))
    assertEquals(selector.get("automod.evergreen"), Some(BSONBoolean(true)))
    assertEquals(selector.get("automod.lockedBy"), Some(BSONNull))
    assertEquals(selector.get("automod.commercial"), Some(BSONNull))
    val first = UblogBsonHandlers.automodSelector(post.copy(automod = None, image = None))
    assertEquals(first.get("automod"), Some(BSONNull))
    assertEquals(first.get("image.id"), Some(BSONNull))
