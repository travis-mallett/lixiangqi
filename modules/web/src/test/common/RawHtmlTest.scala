package lila.common

import lila.core.config.NetDomain

import RawHtml.*

class RawHtmlTest extends munit.FunSuite:

  given NetDomain = NetDomain("lixiangqi.org")
  given munit.Compare[Html, String] with
    def isEqual(obtained: Html, expected: String): Boolean = obtained.value == expected

  val htmlTags = "<[^>]++>".r
  def copyLinkConsistency(text: String) =
    // Plain text of linkified text >> linkify to the same result.
    val firstHtml = addLinks(text)
    val copyText = htmlTags.replaceAllIn(firstHtml.value, "")
    assertEquals(firstHtml, addLinks(copyText))

  test("http external"):
    val url = "http://zombo.com"
    assertEquals(
      addLinks(s"""link to $url here"""),
      s"""link to <a rel="nofollow noreferrer" href="$url" target="_blank">$url</a> here"""
    )
  test("hide https >> text"):
    val url = "zombo.com"
    assertEquals(
      addLinks(s"""link to https://$url here"""),
      s"""link to <a rel="nofollow noreferrer" href="https://$url" target="_blank">$url</a> here"""
    )
  test("default to https"):
    val url = "zombo.com"
    assertEquals(
      addLinks(s"""link to $url here"""),
      s"""link to <a rel="nofollow noreferrer" href="https://$url" target="_blank">$url</a> here"""
    )
  test("skip buggy url like http://foo@bar"):
    val url = "http://foo@bar"
    assert(!addLinks(s"""link to $url here""").value.contains("""href="http://foo""""))
  test("ignore image from untrusted host"):
    val url = "http://zombo.com/pic.jpg"
    assertEquals(
      addLinks(s"""link to $url here"""),
      s"""link to <a rel="nofollow noreferrer" href="$url" target="_blank">$url</a> here"""
    )
  test("detect direct giphy gif URL"):
    val url = "https://media.giphy.com/media/s0mE1d/giphy.gif"
    val picUrl = "https://media.giphy.com/media/s0mE1d/giphy.gif"
    assertEquals(
      addLinks(s"""img to $url here"""),
      s"""img to <img class="embed" src="$picUrl" alt="$url"/> here"""
    )
  test("detect indirect without tags giphy gif URL"):
    val url = "https://giphy.com/gifs/s0mE1d"
    val picUrl = "https://media.giphy.com/media/s0mE1d/giphy.gif"
    assertEquals(
      addLinks(s"""img to $url here"""),
      s"""img to <img class="embed" src="$picUrl" alt="$url"/> here"""
    )
  test("detect indirect with tags giphy gif URL"):
    val url = "https://giphy.com/gifs/some-text-1-s0mE1d"
    val picUrl = "https://media.giphy.com/media/s0mE1d/giphy.gif"
    assertEquals(
      addLinks(s"""img to $url here"""),
      s"""img to <img class="embed" src="$picUrl" alt="$url"/> here"""
    )
  test("detect imgur image URL"):
    val url = "https://imgur.com/NXy19Im"
    val picUrl = "https://i.imgur.com/NXy19Im.jpg"
    assertEquals(
      addLinks(s"""img to $url here"""),
      s"""img to <img class="embed" src="$picUrl" alt="$url"/> here"""
    )
  test("ignore imgur image URL >> quotes"):
    val url = "http://i.imgur.com/Cku31nh.png"
    assertEquals(
      addLinks(s"""img to "$url" here"""),
      s"""img to &quot;<a rel="nofollow noreferrer" href="$url" target="_blank">$url</a>&quot; here"""
    )
  test("ignore imgur gallery URL"):
    val url = "http://imgur.com/gallery/pMtTE"
    assertEquals(
      addLinks(s"""link to $url here"""),
      s"""link to <a rel="nofollow noreferrer" href="$url" target="_blank">$url</a> here"""
    )
  test("detect i.ibb image URL"):
    val url = "https://i.ibb.co/DH1h40Wc/4d1c3ca94244.png"
    val picUrl = url
    assertEquals(
      addLinks(s"""img to $url here"""),
      s"""img to <img class="embed" src="$picUrl" alt="$url"/> here"""
    )
  test("ignore i.ibb image URL >> quotes"):
    val url = "https://i.ibb.co/DH1h40Wc/4d1c3ca94244.png"
    assertEquals(
      addLinks(s"""img to "$url" here"""),
      s"""img to &quot;<a rel="nofollow noreferrer" href="$url" target="_blank">i.ibb.co/DH1h40Wc/4d1c3ca94244.png</a>&quot; here"""
    )

  test("internal links"):
    assertEquals(
      addLinks("lixiangqi.org/@/foo/games"),
      """<a href="/@/foo/games">lixiangqi.org/@/foo/games</a>"""
    )
    assertEquals(addLinks("lixiangqi.org/@/foo"), """<a href="/@/foo">@foo</a>""")
    assertEquals(addLinks("http://lixiangqi.org/"), """<a href="/">lixiangqi.org/</a>""")
    assertEquals(addLinks("http://lixiangqi.org"), """<a href="/">lixiangqi.org</a>""")
    assertEquals(addLinks("@foo"), """<a href="/@/foo">@foo</a>""")

  test("handle weird characters"):
    assertEquals(addLinks("lixiangqi.org/-–%20"), """<a href="/-–%20">lixiangqi.org/-–%20</a>""")

  test("handle multiple links"):
    assertEquals(
      addLinks("@foo blah lixiangqi.org"),
      """<a href="/@/foo">@foo</a> blah <a href="/">lixiangqi.org</a>"""
    )
    assertEquals(
      addLinks("b foo.com blah lixiangqi.org"),
      """b <a rel="nofollow noreferrer" href="https://foo.com" target="_blank">foo.com</a> blah <a href="/">lixiangqi.org</a>"""
    )

  test("handle trailing punctuation"):
    assertEquals(addLinks("lixiangqi.org."), """<a href="/">lixiangqi.org</a>.""")
    assertEquals(addLinks("lixiangqi.org)"), """<a href="/">lixiangqi.org</a>)""")
    assertEquals(addLinks("lixiangqi.org/()"), """<a href="/()">lixiangqi.org/()</a>""")

    assertEquals(addLinks("lixiangqi.org/())"), """<a href="/()">lixiangqi.org/()</a>)""")
    assertEquals(addLinks("lixiangqi.org/(2)-)?"), """<a href="/(2)-">lixiangqi.org/(2)-</a>)?""")

    assertEquals(addLinks("lixiangqi.org.-"), """<a href="/">lixiangqi.org</a>.-""")

    assertEquals(addLinks("lixiangqi.org/foo:bar"), """<a href="/foo:bar">lixiangqi.org/foo:bar</a>""")
    assertEquals(addLinks("lixiangqi.org/foo:bar:"), """<a href="/foo:bar">lixiangqi.org/foo:bar</a>:""")

  test("handle embedded links"):
    assertEquals(addLinks(".lixiangqi.org"), """.lixiangqi.org""")
    assertEquals(addLinks("/lixiangqi.org"), """/lixiangqi.org""")
    assertEquals(addLinks(".http://lixiangqi.org"), """.<a href="/">lixiangqi.org</a>""")

    assertEquals(addLinks("/http://lixiangqi.org"), """/<a href="/">lixiangqi.org</a>""")

  test("handle ambig path separator"):
    assertEquals(addLinks("lixiangqi.org#f"), """<a href="/#f">lixiangqi.org/#f</a>""")
    assertEquals(addLinks("lixiangqi.org?f"), """<a href="/?f">lixiangqi.org/?f</a>""")

  test("pass through plain text (fast case)"):
    val noUrl = "blah blah foobar"
    assertEquals(addLinks(noUrl), Html(noUrl))

  test("remove tracking tags"):
    val url = "example.com?UTM_CAMPAIGN=spy&utm_source=4everEVIL"
    val clean = "example.com/"
    assertEquals(
      addLinks(url),
      s"""<a rel="nofollow noreferrer" href="https://$clean" target="_blank">$clean</a>"""
    )

  test("tracking parameters be removed"):
    assertEquals(removeUrlTrackingParameters("example.com?utm_campaign=spy&utm_source=evil"), "example.com")
    assertEquals(
      removeUrlTrackingParameters("example.com?UTM_CAMPAIGN=spy&utm_source=4everEVIL"),
      "example.com"
    )
    assertEquals(
      removeUrlTrackingParameters("example.com?UTM_CAMPAIGN=spy&amp;utm_source=4everEVIL"),
      "example.com"
    )
    assertEquals(removeUrlTrackingParameters("example.com?gclid=spy"), "example.com")
    assertEquals(removeUrlTrackingParameters("example.com?notutm_a=ok"), "example.com?notutm_a=ok")
  test("tracking parameters preserve other params"):
    assertEquals(
      removeUrlTrackingParameters("example.com?foo=42&utm_campaign=spy&bar=yay&utm_source=evil"),
      "example.com?foo=42&bar=yay"
    )

  test("markdown add http links"):
    val md = "[Example](http://example.com)"
    assertEquals(
      markdownLinksAndRichText(md),
      Html("""<a rel="nofollow noopener noreferrer" href="http://example.com">Example</a>""")
    )

  test("markdown handle $ >> link content"):
    val md =
      "[$$$ test 9$ prize](https://lixiangqi.org/tournament)"
    assertEquals(
      markdownLinksAndRichText(md),
      Html(
        """<a rel="nofollow noopener noreferrer" href="https://lixiangqi.org/tournament">$$$ test 9$ prize</a>"""
      )
    )

  test("markdown only allow safe protocols"):
    val md = Html("A [link](javascript:powned) that is not safe.")
    assertEquals(markdownLinksAndRichText(md.value), md)

  test("markdown not add br"):
    assertEquals(markdownLinksAndRichText("\n"), Html("\n"))

  test("plain text is escaped exactly once"):
    assertEquals(markdownLinksAndRichText("&"), Html("&amp;"))

  test("markdown remove tracking tags"):
    val md = "[Example](http://example.com?utm_campaign=spy&utm_source=evil)"
    assertEquals(
      markdownLinksAndRichText(md),
      Html("""<a rel="nofollow noopener noreferrer" href="http://example.com">Example</a>""")
    )

  test("render bare URLs around Markdown without double escaping or nesting links"):
    val md = "https://example.com/a [A & B](https://example.com/b?a=1&b=$2) https://example.com/c."
    val rendered = markdownLinksAndRichText(md).value
    assertEquals("<a ".r.findAllIn(rendered).length, 3)
    assert(rendered.contains("""href="https://example.com/a""""))
    assert(rendered.contains("""href="https://example.com/b?a=1&amp;b=$2">A &amp; B</a>"""))
    assert(rendered.endsWith("example.com/c</a>."))

  test("escape labels and surrounding text once, keeping adjacent links separate"):
    val md = "<em>[<a>](https://example.com)[https://example.com](http://example.org)</em>"
    val rendered = markdownLinksAndRichText(md).value
    assert(rendered.startsWith("&lt;em&gt;<a "))
    assert(rendered.contains("&gt;</a><a "))
    assert(rendered.endsWith("https://example.com</a>&lt;/em&gt;"))
    assertEquals("<a ".r.findAllIn(rendered).length, 2)

  test("atUser expand valid"):
    assertEquals(expandAtUser("@foo"), List("lixiangqi.org/@/foo"))
    assertEquals(expandAtUser("@2foo"), List("lixiangqi.org/@/2foo"))
    assertEquals(expandAtUser("@foo."), List("lixiangqi.org/@/foo", "."))
    assertEquals(expandAtUser("@foo.com"), List("@foo.com"))

    assertEquals(expandAtUser("@foo./"), List("lixiangqi.org/@/foo", "./"))
    assertEquals(expandAtUser("@foo/games"), List("lixiangqi.org/@/foo", "/games"))

  test("linkConsistency at user links"):
    copyLinkConsistency("http://example.com")
    copyLinkConsistency("https://example.com/@foo")
    copyLinkConsistency("lixiangqi.org/@/foo")
    copyLinkConsistency("lixiangqi.org/@/foo/games")
    copyLinkConsistency("@foo/games")
    copyLinkConsistency("@foo")

  test("nl2br convert windows style newlines into <br>"):
    assertEquals(nl2br("hello\r\nworld"), "hello<br>world")
    assertEquals(nl2br("\r\nworld"), "<br>world")
    assertEquals(nl2br("hello\r\n"), "hello<br>")
    assertEquals(nl2br("hello\r\nworld\r\nagain"), "hello<br>world<br>again")

  test("nl2br convert posix style newlines into <br>"):
    assertEquals(nl2br("hello\nworld"), "hello<br>world")
    assertEquals(nl2br("\nworld"), "<br>world")
    assertEquals(nl2br("hello\n"), "hello<br>")
    assertEquals(nl2br("hello\nworld\nagain"), "hello<br>world<br>again")

  test("nl2br not output more than two consecutive <br> chars"):
    assertEquals(nl2br("\n\n\n\ndef"), "<br><br>def")
    assertEquals(nl2br("abc\n\n\n\n"), "abc<br><br>")
    assertEquals(nl2br("abc\n\n\n\ndef"), "abc<br><br>def")
    assertEquals(nl2br("abc\n\n\n\ndef\n\n\n\nabc\n\n\n\ndef"), "abc<br><br>def<br><br>abc<br><br>def")

    assertEquals(nl2br("\r\n\r\n\r\n\ndef"), "<br><br>def")
    assertEquals(nl2br("abc\r\n\r\n\r\n\r\n"), "abc<br><br>")
    assertEquals(nl2br("abc\r\n\r\n\r\n\r\ndef"), "abc<br><br>def")
    assertEquals(
      nl2br("abc\r\n\r\n\r\n\r\ndef\r\n\r\n\r\n\r\nabc\r\n\r\n\r\n\r\ndef"),
      "abc<br><br>def<br><br>abc<br><br>def"
    )

  test("clean query parameters without losing the first real field or fragment"):
    assertEquals(
      removeUrlTrackingParameters("example.com?utm_source=one-two&amp;tag=a%26b&amp;fbclid=x.y&amp;tag=b#p"),
      "example.com?tag=a%26b&amp;tag=b#p"
    )
    assertEquals(removeUrlTrackingParameters("a?utm\\_source=a-b&x=1#n"), "a?x=1#n")
    assertEquals(removeUrlTrackingParameters("a?utm_source=z#n"), "a#n")
    assertEquals(removeUrlTrackingParameters("a#n?utm_source=z"), "a#n?utm_source=z")
    assertEquals(removeUrlTrackingParameters("a?x=gclid&x=a=b&empty=#here"), "a?x=gclid&x=a=b&empty=#here")
