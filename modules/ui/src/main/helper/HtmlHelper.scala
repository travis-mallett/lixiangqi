package lila.ui

import scalatags.text.Builder

import lila.core.config.NetDomain
import lila.ui.ScalatagsTemplate.{ *, given }

object HtmlHelper:

  val spinner: Frag = div(cls := "spinner", aria.label := "loading")

  def qrcode(url: Url, width: Int = 320): Tag =
    canvas(cls := "qrcode", attr("data-qr-url") := url, attr("data-width") := width)

  def titleOrText(v: String)(using ctx: Context): Modifier = titleOrTextFor(ctx.blind, v)

  def titleOrTextFor(blind: Boolean, v: String): Modifier = (t: Builder) =>
    if blind then t.addChild(StringFrag(v))
    else t.setAttr("title", Builder.GenericAttrValueSource(v))

  def copyMeLink(url: Url, name: Frag): Tag = copyMe(a(targetBlank, href := url)(name))

  def copyMeContent(url: Url, name: Frag): Tag = copyMeLink(url, name)(cls := "fetch-content")

  def copyMeInput(content: String): Tag =
    copyMe(input(spellcheck := "false", readonly, value := content))

  private def copyMe(target: Tag): Tag =
    div(cls := "copy-me")(
      target(cls := "copy-me__target"),
      button(cls := "copy-me__button button button-metal", dataIcon := Icon.Clipboard)
    )

trait HtmlHelper:

  def richText(rawText: String, nl2br: Boolean = true, expandImg: Boolean = true)(using NetDomain): Frag

  protected def isProd: Boolean

  def testId(id: String): Modifier = if isProd then emptyFrag else attr("data-testid") := id

  export HtmlHelper.*
  export scalalib.StringOps.{ shorten, urlencode, addQueryParam, addQueryParams }
