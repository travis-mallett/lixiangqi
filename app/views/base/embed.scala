package views.base

import lila.app.UiEnv.{ *, given }
import lila.ui.ContentSecurityPolicy
import lila.core.i18n.I18nModule

object embed:
  private val embedRobots = meta(name := "robots", content := "noindex, indexifembedded")

  /* a minimalist embed that doesn't load site.ts */
  def minimal(
      title: String,
      cssKeys: List[String] = Nil,
      modules: EsmList = Nil,
      csp: Update[ContentSecurityPolicy] = identity,
      i18nModules: List[I18nModule.Selector] = Nil
  )(body: Modifier*)(using
      ctx: EmbedContext
  ) =
    val policy = lila.web.ContentSecurityPolicy.render(csp(embedCsp.withNonce(ctx.nonce).withInlineIconFont))
    val content = frag(
      page.ui.doctype,
      page.ui.htmlTag(using ctx.lang)(
        cls := Option.unless(ctx.uiTheme == lila.pref.UiThemes.system.key)(ctx.uiTheme),
        head(
          page.ui.charset,
          page.colorScheme(ctx.uiTheme),
          page.ui.viewport,
          embedRobots,
          page.ui.metaCsp(policy),
          st.headTitle(title),
          (ctx.uiTheme == lila.pref.UiThemes.system.key).option(page.ui.systemThemeScript(ctx.nonce.some)),
          page.pieceSetImages.load(ctx.pieceSet, lila.pref.PieceSets.assets(ctx.pieceSet)),
          cssTag("lib.theme.all"),
          cssKeys.map(cssTag),
          page.ui.documentSetup(ctx.nonce.some),
          page.ui.lichessFontFaceCss,
          page.ui.scriptsPreload(
            i18nModules.map(mod => s"i18n/${mod(I18nModule)}.${ctx.lang.code}") ::: modules.flatMap(
              _.map(_.key)
            )
          )
        ),
        st.body(
          bodyModifiers,
          body,
          page.ui.inlineJs(ctx.nonce),
          page.ui.modulesInit(modules, ctx.nonce.some)
        )
      )
    )
    lila.ui.RenderedPage(content.render, policy, ctx.lang.code)

  private def bodyModifiers(using ctx: EmbedContext) = List(
    cls := "board-embed",
    page.ui.dataSoundSet := lila.pref.SoundSets.none.key,
    page.ui.dataMusicSet := lila.pref.MusicSets.none.key,
    page.ui.dataAssetUrl,
    page.ui.dataAssetVersion := assetVersion.value,
    page.ui.dataUiTheme := ctx.uiTheme,
    page.ui.dataColorScheme := lila.pref.UiThemes(ctx.uiTheme).colorScheme.key,
    page.ui.dataPieceSet := ctx.pieceSet,
    page.ui.dataBoard := ctx.boardTheme,
    page.ui.dataSocketDomains,
    style := {
      val board = lila.pref.BoardThemes(ctx.boardTheme)
      val defaultTexture = board.textures.get("xiangqi-9x10").fold("none")(t => s"url(${assetUrl(t).value})")
      board.geometries.toList.map { (geometry, path) =>
        val texture = board.textures.get(geometry).fold("none")(t => s"url(${assetUrl(t).value})")
        s"---board-image-$geometry:url(${assetUrl(path).value});---board-texture-$geometry:$texture;"
      }.mkString +
        s"---board-image:url(${assetUrl(s"images/board/${board.file}").value});" +
        s"---board-texture:$defaultTexture;" +
        s"---cg-ccw:${board.coordinateLight};---cg-ccb:${board.coordinateDark};" +
        "---cg-cs:none;---board-opacity:100;---board-brightness:100;---board-contrast:100;---board-saturation:100;---board-hue:0;"
    }
  )

  /* a heavier embed that loads site.ts and connects to WS */
  def site(
      title: String,
      cssKeys: List[String] = Nil,
      modules: EsmList = Nil,
      pageModule: Option[PageModule] = None,
      csp: Update[ContentSecurityPolicy] = identity,
      i18nModules: List[I18nModule.Selector] = Nil
  )(body: Modifier*)(using ctx: EmbedContext) =
    val policy =
      lila.web.ContentSecurityPolicy.render(csp(basicCsp.forEmbed.withNonce(ctx.nonce).withInlineIconFont))
    val allModules = modules ++ pageModule.so(module => esmPage(module.name))
    val content = frag(
      page.ui.doctype,
      page.ui.htmlTag(using ctx.lang)(
        cls := Option.unless(ctx.uiTheme == lila.pref.UiThemes.system.key)(ctx.uiTheme),
        head(
          page.ui.charset,
          page.colorScheme(ctx.uiTheme),
          page.ui.viewport,
          embedRobots,
          page.ui.metaCsp(policy),
          st.headTitle(title),
          (ctx.uiTheme == lila.pref.UiThemes.system.key).option(page.ui.systemThemeScript(ctx.nonce.some)),
          page.pieceSetImages.load(ctx.pieceSet, lila.pref.PieceSets.assets(ctx.pieceSet)),
          cssTag("lib.theme.all"),
          cssKeys.map(cssTag),
          page.ui.documentSetup(ctx.nonce.some),
          page.ui.sitePreload(List[I18nModule.Selector](_.site, _.timeago) ++ i18nModules, allModules),
          page.ui.lichessFontFaceCss
        ),
        st.body(bodyModifiers)(
          body,
          page.ui.inlineJs(ctx.nonce),
          page.ui.modulesInit(allModules, ctx.nonce.some),
          pageModule.map { mod => frag(jsonScript(mod.data)) }
        )
      )
    )
    lila.ui.RenderedPage(content.render, policy, ctx.lang.code)
