package lila.i18n

import play.api.i18n.Lang
import scalalib.model.Language

class LanguageLinksTest extends munit.FunSuite:
  test("explicit Chinese and Vietnamese URLs resolve without language negotiation"):
    assertEquals(LangPicker.byHref(Language("zh")), LangPicker.ByHref.Found(Lang("zh", "CN")))
    assertEquals(LangPicker.byHref(Language("vi")), LangPicker.ByHref.Found(Lang("vi", "VN")))
    assertEquals(LangPicker.byHref(Language("en")), LangPicker.ByHref.Found(Lang("en", "US")))
    assertEquals(LangPicker.byHref(Language("zz")), LangPicker.ByHref.NotFound)
    assertEquals(LangPicker.byHref(Language("zh-TW")), LangPicker.ByHref.Found(Lang("zh", "TW")))
    assertEquals(LangPicker.byHref(Language("tc")), LangPicker.ByHref.Redir(Lang("zh", "TW")))

  test("Chinese script takes precedence over region in negotiated language preferences"):
    List("zh-HK", "zh-MO", "zh-Hant", "zh-Hant-CN", "zh-TW").foreach: code =>
      assertEquals(LangPicker.byStr(code), Some(Lang("zh", "TW")), code)
    List("zh", "zh-CN", "zh-SG", "zh-Hans", "zh-Hans-HK").foreach: code =>
      assertEquals(LangPicker.byStr(code), Some(Lang("zh", "CN")), code)
