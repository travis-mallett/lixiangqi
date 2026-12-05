package lila.cms

import scalalib.model.Language
import lila.core.id.CmsPageKey

class CmsPageTest extends munit.FunSuite:
  test("public formats select a published edition and editors retain draft previews"):
    val key = CmsPageKey("about")
    val english = CmsPageDefaults.get(key).get
    val chinese = english.copy(language = Language("zh"), live = false)
    val languages = List(chinese.language, english.language)
    val editions = List(chinese, english)
    assertEquals(CmsPage.select(key, languages, editions, canPreview = false), Some(english))
    assertEquals(CmsPage.select(key, languages, editions, canPreview = true), Some(chinese))
    assertEquals(CmsPage.select(key, languages, List(chinese), canPreview = false), Some(english))
    val customKey = CmsPageKey("custom-article")
    val draft = chinese.copy(key = customKey)
    assertEquals(CmsPage.select(customKey, languages, List(draft), canPreview = false), None)
    assertEquals(CmsPage.select(key, languages, Nil, canPreview = false), Some(english))

  test("an explicit unavailable language still queries the customized published policy before defaults"):
    val key = CmsPageKey("privacy")
    val published = CmsPageDefaults.get(key).get.copy(markdown = Markdown("Published site policy"))
    val language = Language("zh")
    val preferred = CmsPage.preferredLanguages(Some(language), List(Language("vi")))
    assertEquals(preferred, List(language, published.language))
    val draft = published.copy(language = language, markdown = Markdown("Draft policy"), live = false)
    for stored <- List(List(published), List(draft, published)) do
      assertEquals(CmsPage.select(key, preferred, stored, canPreview = false), Some(published))
