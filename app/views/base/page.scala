package views.base

import play.api.libs.json.JsString
import lila.pref.Appearance.given

import lila.app.UiEnv.{ *, given }
import lila.common.String.html.safeJsonValue
import lila.ui.{ RenderedPage, PageFlags }
import lila.mon.extensions.*

object page:

  val pieceSetImages = lila.web.ui.PieceSetImages(assetHelper, lila.pref.PieceSets.shadows)

  val ui = lila.web.ui.layout(helpers, assetHelper)(
    reportScoreThreshold = env.report.scoreThresholdsSetting.get,
    reportScore = () => env.report.api.maxScores.dmap(_.highest).awaitOrElse(50.millis, "nbReports", 0)
  )
  import ui.*

  private val topnav = lila.web.ui.TopNav(helpers)

  def browserTitle(p: Page)(using ctx: Context): String =
    val prodTitle = p.browserTitle(siteName)
    if env.mode.isProd then prodTitle
    else s"${ctx.me.so(_.username.value + " ")} $prodTitle"

  private def metaThemeColor(using ctx: Context): Frag =
    raw(s"""<meta name="theme-color" content="${ctx.pref.themeColor}">""")

  // Set the document canvas before external stylesheets load, including in TV embeds.
  def colorScheme(uiTheme: String): Frag =
    meta(
      name := "color-scheme",
      content := (if uiTheme == lila.pref.UiThemes.system.key then "light dark"
                  else lila.pref.UiThemes(uiTheme).colorScheme.key)
    )

  def boardStyle(zoomable: Boolean)(using ctx: Context) =
    val board = lila.pref.BoardThemes(ctx.pref.boardTheme)
    val defaultTexture = board.textures.get("xiangqi-9x10").fold("none")(t => s"url(${assetUrl(t).value})")
    board.geometries.toList.map { (geometry, path) =>
      val texture = board.textures.get(geometry).fold("none")(t => s"url(${assetUrl(t).value})")
      s"---board-image-$geometry:url(${assetUrl(path).value});---board-texture-$geometry:$texture;"
    }.mkString +
      s"---board-image:url(${assetUrl(s"images/board/${board.file}").value});" +
      s"---board-texture:$defaultTexture;" +
      s"---cg-ccw:${board.coordinateLight};" +
      s"---cg-ccb:${board.coordinateDark};" +
      "---cg-cs:none;" +
      s"---board-opacity:${ctx.pref.boardOpacity};" +
      s"---board-brightness:${ctx.pref.boardBrightness};" +
      s"---board-contrast:${ctx.pref.boardContrast};" +
      s"---board-saturation:${ctx.pref.boardSaturation};" +
      s"---board-hue:${ctx.pref.boardHue};" +
      zoomable.so(s"---zoom:$pageZoom;")

  def apply(p: Page)(using ctx: PageContext): RenderedPage =
    import ctx.pref
    val anonOnboarding = ctx.isAnon.so(lila.security.EmailConfirm.cookie.get(ctx.req))
    val allModules = p.modules ++
      p.pageModule.so(module => esmPage(module.name)) ++
      ctx.needsFp.so(fingerprintTag) ++
      anonOnboarding.isDefined.so(esmInitBit("emailErrorCheck"))
    val zenable = p.flags(PageFlags.zen)
    val playing = p.flags(PageFlags.playing)
    // Directories and puzzle themes can have partial translations. Check the exact
    // visible text before treating a localized UI as an English fallback.
    val englishFallback = lila.i18n.Registry.hasOnlyFallback(ctx.lang, p.primaryText)
    val canonical = p.canonicalUrl
      .orElse(
        p.withHrefLangs.map(path =>
          Url(
            netBaseUrl.value + lila.ui.PageLinks.localizedCanonical(path.value, ctx.req.path, englishFallback)
          )
        )
      )
      .orElse(p.openGraph.map(_.url))
      .getOrElse(Url(netBaseUrl.value + lila.ui.PageLinks.withoutTracking(ctx.req.uri)))
    val contentLanguage = p.contentLanguage
      .orElse(englishFallback.option("en"))
      .orElse(
        p.withHrefLangs.flatMap(path => lila.ui.PageLinks.primaryContentLanguage(path.value, ctx.lang.code))
      )
    val documentLanguage = contentLanguage.getOrElse(ctx.lang.code)
    val policy = lila.web.ContentSecurityPolicy.render(
      lila.web.ContentSecurityPolicy.withBackground(
        p.csp.fold(defaultCsp)(_(defaultCsp)),
        picker = !p.flags(PageFlags.noHeader),
        saved = pref.backgroundImage
      )
    )
    val pageFrag = frag(
      doctype,
      htmlTagFor(documentLanguage)(
        cls := List(
          ctx.pref.uiTheme ->
            (ctx.impersonatedBy.isEmpty && !ctx.blind && ctx.pref.uiTheme != lila.pref.UiThemes.system.key),
          "has-background" -> pref.backgroundImage.isDefined
        ),
        topComment,
        head(
          charset,
          colorScheme(
            if ctx.impersonatedBy.isDefined || pref.uiTheme == lila.pref.UiThemes.system.key then
              lila.pref.UiThemes.system.key
            else if ctx.blind then lila.pref.UiThemes.dark.key
            else pref.uiTheme
          ),
          viewport,
          metaCsp(policy),
          metaThemeColor,
          st.headTitle(browserTitle(p)),
          cssTag("lib.theme.all"),
          cssTag("site"),
          ctx.data.inquiry.isDefined.option(cssTag("mod.inquiry")),
          ctx.impersonatedBy.isDefined.option(cssTag("mod.impersonate")),
          ctx.blind.option(cssTag("bits.blind")),
          p.cssKeys.map(cssTag),
          documentSetup(ctx.nonce),
          p.openGraph.map(graph => meta(name := "description", content := graph.description)),
          link(rel := "mask-icon", href := staticAssetUrl("logo/lixiangqi.svg"), attr("color") := "black"),
          favicons,
          (p.flags(PageFlags.noRobots) || !netConfig.crawlable).option(noRobots),
          contentLanguage.isEmpty.option(noTranslate),
          (!p.flags(PageFlags.noRobots)).option(link(rel := "canonical", href := canonical)),
          p.openGraph.map: graph =>
            val image = graph.image.orElse(
              (!p.flags(PageFlags.noRobots) && graph.`type` == "website")
                .option(staticAssetUrl("logo/lixiangqi-card.png"))
            )
            lila.web.ui.openGraph(graph.copy(url = canonical, image = image), siteName, documentLanguage)
          ,
          p.atomLinkTag | dailyNewsAtom,
          pref.backgroundImage.map { loc =>
            val url =
              if loc.startsWith("/assets/") then assetUrl(loc.drop(8)).value
              else loc
            val safeUrl = safeJsonValue(JsString(url)).value
            raw(
              s"""<style id="bg-data">html.has-background::before{background-image:url($safeUrl);}</style>"""
            )
          },
          fontsPreload,
          manifests,
          (!p.flags(PageFlags.noRobots)).option(p.withHrefLangs.map(hrefLangs)),
          sitePreload(p.i18nModules, ctx.data.inquiry.isDefined.option(Esm("mod.inquiry")) :: allModules),
          lichessFontFaceCss,
          pieceSetImages.load(ctx.pref.pieceSet, lila.pref.PieceSets.assets(ctx.pref.pieceSet)),
          (ctx.pref.uiTheme == lila.pref.UiThemes.system.key || ctx.impersonatedBy.isDefined)
            .so(systemThemeScript(ctx.nonce)),
          p.extraHead
        ),
        st.body(
          st.lang := ctx.lang.code,
          cls := {
            val baseClass = s"coords-${pref.coordsClass}"
            List(
              baseClass -> true,
              "has-background" -> pref.backgroundImage.isDefined,
              "simple-board" -> pref.simpleBoard,
              "piece-letter" -> pref.pieceNotationIsLetter,
              "blind-mode" -> ctx.blind,
              "kid" -> ctx.kid.yes,
              "mobile" -> lila.common.HTTPRequest.isMobileBrowser(ctx.req),
              "playing fixed-scroll" -> playing,
              "no-rating" -> (!pref.showRatings || (playing && pref.hideRatingsInGame)),
              "no-flair" -> !pref.flairs,
              "zen" -> (zenable && (pref.isZen || (playing && pref.isZenAuto))),
              "zenable" -> zenable,
              "zen-auto" -> (zenable && pref.isZenAuto)
            )
          },
          dataVapid := (ctx.isAuth && env.security.lilaCookie.isRememberMe(ctx.req))
            .option(env.push.vapidPublicKey),
          dataUser := ctx.userId,
          dataUsername := ctx.username,
          dataSoundSet := pref.soundSet,
          dataMusicSet := pref.musicSet,
          attr("data-background") := pref.appearance.background,
          attr("data-traffic") := (env.traffic.enabled && !lila.common.ClientName(ctx.req).isCrawler &&
            !ctx.req.cookies.get("traffic-opt-out").exists(_.value == "1") &&
            (env.traffic.collectStaff || !ctx.me
              .exists(me => lila.core.perm.Granter.of(_.ViewTrafficStats)(me.value)))),
          attr("data-traffic-page") := lila.common.HTTPRequest.actionName(ctx.req),
          attr("data-socket-domains") := (if ~pref.usingAltSocket then netConfig.socketAlts
                                          else netConfig.socketDomains).mkString(","),
          dataAssetUrl,
          dataAssetVersion := assetVersion,
          dataNonce := ctx.nonce,
          dataUiTheme := pref.uiTheme,
          dataColorScheme := pref.colorScheme,
          dataBoard := pref.boardTheme,
          attr("data-variant-appearance") := play.api.libs.json.Json.stringify(
            play.api.libs.json.Json.toJson(pref.appearance.variants)
          ),
          dataPieceSet := pref.pieceSet,
          attr("data-board-animations") := pref.boardAnimations,
          attr("data-board-motion") := pref.animationMillis,
          dataAnnounce := lila.web.AnnounceApi.get.map(a => safeJsonValue(a.json)),
          attr("data-i18n-catalog") := assetHelper.manifest
            .js(s"i18n/${ctx.lang.code}")
            .map(name => staticAssetUrl(s"compiled/$name")),
          style := boardStyle(p.flags(PageFlags.zoom))
        )(
          blindModeForm,
          for in <- ctx.data.inquiry; me <- ctx.me yield views.mod.inquiryUi(in)(using ctx, me),
          ctx.me.ifTrue(ctx.impersonatedBy.isDefined).map { views.mod.ui.impersonate(_) },
          anonOnboarding.map: u =>
            frag(cssTag("bits.email-confirm"), views.auth.checkYourEmailBanner(u.username, u.email)),
          zenable.option(zenZone),
          Option.unless(p.flags(PageFlags.noHeader)):
            ui.siteHeader(
              isAppealUser = ctx.isAppealUser,
              challenges = ctx.nbChallenges,
              notifications = ctx.nbNotifications.value,
              error = ctx.data.error,
              topnav = topnav()
            )
          ,
          div(
            id := "main-wrap",
            st.lang := contentLanguage,
            cls := List(
              "full-screen-force" -> p.flags(PageFlags.fullScreen),
              "is2d" -> true
            )
          )(p.transform(p.body)),
          bottomHtml,
          ctx.nonce.map(inlineJs(_, allModules)),
          modulesInit(allModules, ctx.nonce),
          p.pageModule.map { mod => frag(jsonScript(mod.data)) }
        )
      )
    )
    RenderedPage(pageFrag.render, policy, documentLanguage)
