package lila.ui

import play.api.libs.json.*

import lila.core.config.{ BaseUrl, RouteUrl, AssetBaseUrl, ImageGetOrigin }
import lila.core.data.SafeJsonStr
import lila.ui.ScalatagsTemplate.{ *, given }

trait AssetHelper:

  export lila.ui.Esm

  def netBaseUrl: BaseUrl
  def routeUrl: RouteUrl
  def assetBaseUrl: AssetBaseUrl
  def assetUrl(path: String): Url
  def safeJsonValue(jsValue: JsValue): SafeJsonStr
  def imageGetOrigin: ImageGetOrigin

  def structuredData(data: JsObject): Frag =
    script(tpe := "application/ld+json")(raw(safeJsonValue(data).value))

  // The current page is the final item. Omitting its item URL lets the document
  // supply the canonical destination, including the selected language.
  def breadcrumb(parent: String, parentUrl: Url, current: String): Frag =
    structuredData(
      Json.obj(
        "@context" -> "https://schema.org",
        "@type" -> "BreadcrumbList",
        "itemListElement" -> Json.arr(
          Json.obj("@type" -> "ListItem", "position" -> 1, "name" -> parent, "item" -> parentUrl.value),
          Json.obj("@type" -> "ListItem", "position" -> 2, "name" -> current)
        )
      )
    )

  given ImageGetOrigin = imageGetOrigin

  private val load = "site.asset.loadEsm"

  given Conversion[Esm, EsmList] with
    def apply(Esm: Esm): EsmList = List(Some(Esm))
  given Conversion[Option[Esm], EsmList] with
    def apply(esmOption: Option[Esm]): EsmList = List(esmOption)

  def esmInit(key: String): Esm =
    Esm(key, embedJsUnsafeLoadThen(s"$load('$key')"))
  def esmInit(key: String, json: SafeJsonStr): Esm =
    Esm(key, embedJsUnsafeLoadThen(s"$load('$key',{init:$json})"))
  def esmInit[A: Writes](key: String, value: A): Esm =
    esmInit(key, safeJsonValue(Json.toJson(value)))
  def esmInitObj(key: String, args: JsObject): Esm =
    esmInit(key, safeJsonValue(args))
  def esmInitObj(key: String, args: (String, Json.JsValueWrapper)*): Esm =
    esmInitObj(key, Json.obj(args*))
  def esmInitBit(fn: String, args: (String, Json.JsValueWrapper)*): Esm =
    esmInit("bits", safeJsonValue(Json.obj(args*) + ("fn" -> JsString(fn))))
  def esmPage(key: String): Esm =
    Esm(key, embedJsUnsafeLoadThen(s"site.asset.loadEsmPage('$key')"))

  val infiniteScrollEsmInit: Esm = esmInit("bits.infiniteScroll")
  val captchaEsm: Esm = Esm("bits.captcha")

  // load iife scripts in <head> and defer
  def iifeModule(path: String): Frag = script(deferAttr, src := assetUrl(path).value)

  def embedJsUnsafe(js: String): WithNonce[Frag] = nonce =>
    raw:
      val nonceAttr = nonce.so(n => s""" nonce="$n"""")
      s"""<script$nonceAttr>$js</script>"""

  def embedJsUnsafeLoadThen(js: String): WithNonce[Frag] = embedJsUnsafe(s"""site.load.then(()=>{$js})""")

  // bump flairs version if a flair is changed only (not added or removed)
  val flairVersion = "______4"

  // Bump the federation asset version when changing an existing flag.
  val playerFederationVersion = "______2"

  def staticAssetUrl(path: String): Url = Url(s"$assetBaseUrl/assets/$path")

  def staticCompiledUrl(path: String): Url = staticAssetUrl(s"compiled/$path")

  def cdnUrl(path: String) = Url(s"$assetBaseUrl$path")

  def flairSrc(flair: Flair): Url = staticAssetUrl(s"$flairVersion/flair/img/$flair.webp")

  def iconFlair(flair: Flair): Tag = decorativeImg(cls := "icon-flair", src := flairSrc(flair))

  def imagePreload(url: Url) =
    raw(s"""<link rel="preload" href="$url" as="image" fetchpriority="high">""")

  def preload(url: Url, as: String, crossorigin: Boolean, tpe: Option[String] = None) =
    val linkType = tpe.so(t => s""" type="$t"""")
    raw:
      s"""<link rel="preload" href="$url" as="$as"$linkType${crossorigin.so(" crossorigin")}>"""

  def fingerprintTag: EsmList = Esm("bits.fipr")

  def analyseNvuiTag(using ctx: Context) = ctx.blind.option(Esm("analyse.nvui"))

  def pathUrl(path: String): Url = Url(s"${netBaseUrl}$path")

  def fenThumbnailUrl(
      fen: String,
      orientation: Option[lila.xiangqi.Xiangqi.Side] = None,
      lastMove: Option[String] = None
  )(using ctx: Context): Url = cdnUrl:
    routes.Export
      .fenThumbnail(
        fen,
        orientation.map(_.key),
        lastMove,
        ctx.pref.boardTheme.some,
        ctx.pref.pieceSet.some
      )
      .url
