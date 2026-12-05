package lila.oauth

import lila.db.dsl.{ *, given }

class AccessTokenExpiryTest extends munit.FunSuite:
  test("signed and plain credentials resolve to the same stored token"):
    import scalalib.net.Bearer
    val plain = Bearer("fixture")
    assertEquals(AccessToken.splitSignedBearer(plain), (plain, None))
    assertEquals(AccessToken.idFromPresented(Bearer("fixture:sig")), AccessToken.idFrom(plain))
    assertEquals(AccessToken.splitSignedBearer(Bearer("fixture:sig")), (plain, Some("sig")))

  test("cached authentication preserves the expiry instant and rejects its exact boundary"):
    val at = nowInstant
    val record =
      $doc("_id" -> "fixture", "userId" -> "mobile-test", "scopes" -> List("mobile:play"), "expires" -> at)
    val decoded = summon[reactivemongo.api.bson.BSONDocumentReader[AccessToken.ForAuth]].readTry(record).get
    val expires = decoded.expires.get
    assert(AccessToken.activeAt(decoded.expires, expires.minusMillis(1)))
    assert(!AccessToken.activeAt(decoded.expires, expires))
    assert(!AccessToken.activeAt(decoded.expires, expires.plusMillis(1)))
    assert(AccessToken.activeAt(None, expires))
