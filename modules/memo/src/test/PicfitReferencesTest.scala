package lila.memo

import reactivemongo.api.AsyncDriver
import scala.concurrent.Await
import lila.core.id.ImageId
import lila.db.dsl.{ *, given }

class PicfitReferencesTest extends munit.FunSuite:
  private given Executor = scala.concurrent.ExecutionContext.global
  private def waitFor[A](f: Fu[A]): A = Await.result(f, 30.seconds)

  test("release every unused file, preserve shared references and retry interrupted storage deletion"):
    val uri = sys.env.get("LIXIANGQI_MEDIA_REPLICA_URI")
    assume(uri.isDefined)
    val driver = new AsyncDriver()
    try
      val connection = waitFor(driver.connect(uri.get))
      val db =
        waitFor(connection.database("picfit_test_" + java.util.UUID.randomUUID().toString.replace("-", "")))
      try
        val coll = db.collection[Coll]("picfit_image")
        val owner = UserId("owner")
        val ref = "team:example"
        def put(name: String, refs: List[String]): ImageId =
          val id = ImageId(name + ".jpg")
          waitFor(
            coll.insert.one(
              $id(id) ++ $doc(
                "user" -> owner,
                "size" -> 5,
                "name" -> name,
                "createdAt" -> nowInstant,
                "refs" -> refs,
                "urls" -> List.empty[String]
              )
            )
          )
          id
        def visible(id: ImageId, who: UserId = owner) =
          waitFor(PicfitApi.displayable(coll, id, who)).isDefined
        val a = put("first", List(ref))
        val b = put("second", List(ref))
        val keep = put("new", List(ref))
        val shared = put("shared", List(ref, "coach:owner"))
        val draft = put("draft", List("draft:owner"))
        assert(visible(draft))
        assert(!visible(draft, UserId("other")))
        assert(!visible(ImageId("missing.png")))
        assert(!visible(put("empty", Nil)))
        assert(!visible(put("mixed", List("title:old", "coach:owner"))))
        assert(!visible(put("legacy", List("title-request.selfie:old"))))
        assert(visible(shared))
        val removed = scala.collection.mutable.Set.empty[ImageId]
        val attempts = scala.collection.mutable.Set.empty[ImageId]
        def release(except: Option[ImageId], fail: Boolean) =
          PicfitApi.release(
            coll,
            ref,
            except,
            pic =>
              attempts += pic.id
              if fail then fufail("storage offline")
              else
                coll
                  .exists($id(pic.id))
                  .map: present =>
                    assert(present)
                    removed += pic.id
                    ()
            ,
            (_, op) => op()
          )
        waitFor(release(Some(keep), false))
        assertEquals(removed.toSet, Set(a, b))
        assert(!waitFor(coll.exists($inIds(List(a, b)))))
        assert(visible(shared) && visible(keep))
        val other = put("other", List(ref))
        attempts.clear()
        waitFor(release(None, true).failed)
        assertEquals(attempts.toSet, Set(keep, other))
        assert(waitFor(coll.exists($id(keep))) && !visible(keep))
        waitFor(release(None, false))
        assertEquals(removed.toSet, Set(a, b, keep, other))
        assert(!waitFor(coll.exists($id(keep))))
        assert(visible(shared))
      finally waitFor(db.drop())
    finally waitFor(driver.close())
