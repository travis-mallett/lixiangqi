package lila.study

import lila.db.dsl.{ *, given }

class StudySearchTest extends munit.FunSuite:
  test("owner and member filters retain phrases and require every search term"):
    val query = StudySearch.parse("owner:Alice member:BOB \"central cannon\" endgame")
    assertEquals(query.owner, Some("alice"))
    assertEquals(query.member, Some("bob"))
    assertEquals(query.text, "\"central cannon\" \"endgame\"")

  test("owner search does not bypass private-study permissions"):
    val query = StudySearch.parse("owner:alice")
    assertEquals(query.selector(None), $doc("visibility" -> "public", "ownerId" -> "alice"))
    val authenticated = query.selector(Some(UserId("bob")))
    assert(authenticated.getAsOpt[List[Bdoc]]("$or").exists(_.contains($doc("uids" -> UserId("bob")))))
    assertEquals(authenticated.getAsOpt[String]("ownerId"), Some("alice"))

  test("native vocabulary and excluded words remain text, never query fields"):
    val query = StudySearch.parse("中炮 -trap $where:evil")
    assertEquals(query.text, "\"中炮\" -\"trap\" \"$where:evil\"")
    assert(!query.selector(None).contains("$where"))

  test("variant filter matches study-supported variants and ignores unsupported variants"):
    val jieqi = StudySearch.parse("variant:jieqi endgame")
    assertEquals(jieqi.variant, Some(lila.xiangqi.GameVariant.Jieqi))
    assertEquals(jieqi.text, "\"endgame\"")
    assertEquals(jieqi.selector(None).getAsOpt[String]("variants"), Some("jieqi"))

    val fallback = StudySearch.parse("endgame", Some(lila.xiangqi.GameVariant.Manchu))
    assertEquals(fallback.variant, Some(lila.xiangqi.GameVariant.Manchu))
    assertEquals(fallback.selector(None).getAsOpt[String]("variants"), Some("manchu"))

    val unsupported = StudySearch.parse("variant:threeKingdoms endgame")
    assertEquals(unsupported.variant, None)
    assert(!unsupported.selector(None).contains("variants"))
