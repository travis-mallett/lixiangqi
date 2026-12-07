package lila.user

import lila.core.user.Profile
import reactivemongo.api.bson.BSONDocument

class ProfileRatingsTest extends munit.FunSuite:
  private val form = UserForm().profile

  test("existing profiles and optional external ratings round trip through the form and BSON"):
    val legacy = BSONHandlers.profileHandler.readTry(BSONDocument("uscfRating" -> 767)).get
    assertEquals(legacy, Profile(uscfRating = Some(767)))
    val updated =
      legacy.copy(tiantianRank = Some("专3-3"), xiangqiComRating = Some(1650), shogiRank = Some("1 dan"))
    assertEquals(form.bind(form.fill(updated).data).get, updated)
    val encoded = BSONHandlers.profileHandler.writeTry(updated).get
    assertEquals(BSONHandlers.profileHandler.readTry(encoded).get, updated)
    assertEquals(form.bind(Map("uscfRating" -> "767")).get, legacy)

  test("external ratings reject impossible grades and invalid Elo"):
    for (field, value) <- List(
        "tiantianRank" -> "学9-3",
        "shogiRank" -> "0 dan",
        "xiangqiComRating" -> "-1",
        "xiangqiComRating" -> "abc"
      )
    do assert(form.bind(Map(field -> value)).hasErrors)
