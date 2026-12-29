package views.site

import lila.app.UiEnv.{ *, given }
import lila.cms.CmsPage
import lila.ui.Xiangqipedia

val message = lila.web.ui.SiteMessage(helpers)
val ui = lila.web.ui.SitePages(helpers)

object page:

  private val faqUi = lila.web.ui.FaqUi(helpers, ui)

  def friendlySites(using Context) =
    val title = trans.web.friendlySites.txt()
    def site(name: String, domain: String, logo: String) =
      a(href := s"https://$domain")(
        img(src := assetUrl(s"images/auth/$logo"), alt := ""),
        span(strong(name), small(domain))
      )
    ui.SitePage(title, "friendly-sites", "page box box-pad")
      .css("bits.page"):
        frag(
          div(cls := "box__top")(h1(title)),
          div(cls := "friendly-sites")(
            site("PyChess", "www.pychess.org", "pychess.png"),
            site("Lichess", "lichess.org", "lichess.svg"),
            site("Lishogi", "lishogi.org", "lishogi.svg")
          )
        )

  def faq(using Context) = faqUi.apply.js(esmInitBit("faq"))

  def withMenu(active: String, p: CmsPage.Render)(using Context) =
    ui.SitePage(
      title = p.title,
      active = active,
      contentCls = "page box box-pad force-ltr"
    ).css("bits.page")
      .copy(contentLanguage = Some(p.language.value), openGraph = views.cms.publicGraph(p))
      .flag(_.noRobots, !p.live)
      .headAppend(views.cms.alternateMarkdown(p)):
        views.cms.pageContent(p)

  def contact(using Context) =
    ui.SitePage(
      title = trans.contact.contact.txt(),
      active = "contact",
      contentCls = "page box box-pad"
    ).css("bits.contact")
      .js(esmInitBit("contact"))(lila.web.ui.contact(netConfig.email))

  def webmasters(using Context) =
    ui.webmasters(lila.pref.PieceSets.all.map(_.key))

object variant:

  private def lobbyUrl(key: String)(using Context) = s"${langHref(routes.Lobby.home)}?variant=$key"

  private def catalogueUrl(key: String)(using Context) = s"${langHref(routes.Cms.variantHome)}#$key"

  private def encyclopedia(url: String, name: Frag)(using Context) =
    p(a(href := url)(trans.site.xiangqiEncyclopedia(), " · ", name))

  def threeKingdoms(using Context) =
    val t = trans.threeKingdoms
    page(
      title = trans.site.threeKingdomsTitle.txt(),
      description = t.rulesIntro.txt(),
      klass = "box-pad page variant",
      kingdomsActive = true
    ):
      frag(
        h1(trans.site.threeKingdomsTitle()),
        div(cls := "body")(
          h2(trans.site.jieqiSetupHeading()),
          p(t.rulesIntro()),
          p(t.timeControl()),
          h2(trans.site.variantPieceMovement()),
          p(t.rulesMovement()),
          p(t.rulesFlyingGeneral()),
          p(t.rulesSoldier()),
          h2(trans.site.jieqiWinningHeading()),
          p(t.rulesCapture()),
          p(t.rulesTurnOrder()),
          p(t.rulesWithdrawal()),
          p(t.rulesFallen()),
          p(t.rulesStalemate()),
          p(t.rulesDuel()),
          p(t.rulesDraw()),
          p(t.rulesPerpetual()),
          p(trans.site.estimatedEloInfo()),
          p(t.rulesConvention()),
          a(cls := "button", href := catalogueUrl("threeKingdoms"))(t.title())
        )
      )

  def banqi(using Context) =
    page(
      title = trans.site.banqiTitle.txt(),
      description = trans.site.banqiSetupText.txt(),
      klass = "box-pad page variant",
      banqiActive = true
    ):
      frag(
        h1(trans.site.banqiTitle()),
        h2(trans.site.banqiLearnToPlay()),
        div(cls := "body")(
          h2(trans.site.jieqiSetupHeading()),
          p(trans.site.banqiSetupText()),
          h2(trans.site.jieqiMovementHeading()),
          p(trans.site.banqiMovementText()),
          h2(trans.site.jieqiWinningHeading()),
          p(trans.site.banqiWinningText()),
          p(trans.site.banqiRankExplanation()),
          encyclopedia(Xiangqipedia.banqi, trans.site.banqi()),
          a(cls := "button", href := lobbyUrl("banqi"))(trans.site.playRatedBanqi())
        )
      )

  def jungle(using Context) =
    page(
      title = trans.site.jungleTitle.txt(),
      description = trans.site.jungleDescription.txt(),
      klass = "box-pad page variant",
      jungleActive = true
    ):
      frag(
        h1(trans.site.jungleTitle()),
        div(cls := "body")(
          a(cls := "button", href := langHref(routes.Learn.jungle))(
            iconTag(Icon.Book)(aria.hidden := true),
            " ",
            trans.jungleLearn.courseTitle()
          ),
          h2(trans.site.jieqiSetupHeading()),
          p(trans.site.jungleSetup()),
          h2(trans.jungleLearn.movementStage()),
          p(trans.site.jungleMovement()),
          p(trans.site.jungleRiver()),
          h2(trans.site.jieqiWinningHeading()),
          p(trans.site.jungleEnding()),
          p(trans.site.estimatedEloInfo()),
          encyclopedia(Xiangqipedia.jungle, trans.site.jungleChess()),
          a(cls := "button", href := catalogueUrl("jungle"))(trans.site.jungleChess())
        )
      )

  def janggi(using Context) =
    page(
      title = trans.site.janggiTitle.txt(),
      description = trans.site.janggiDescription.txt(),
      klass = "box-pad page variant",
      janggiActive = true
    ):
      frag(
        h1(trans.site.janggiTitle()),
        p(trans.site.janggiDescription()),
        p(trans.site.janggiSetup()),
        p(trans.site.janggiMovement()),
        p(trans.site.janggiEnding()),
        a(cls := "button", href := catalogueUrl("janggi"))(trans.site.janggi())
      )

  def manchu(using Context) =
    page(
      title = trans.site.manchuTitle.txt(),
      description = trans.site.manchuShortDescription.txt(),
      klass = "box-pad page variant",
      manchuActive = true
    ):
      frag(
        h1(trans.site.manchuTitle()),
        h2(trans.site.manchuLearnToPlay()),
        div(cls := "body")(
          h2(trans.site.jieqiSetupHeading()),
          p(trans.site.manchuSetupText()),
          h2(trans.site.variantPieceMovement()),
          p(trans.site.manchuMovementText()),
          h2(trans.site.jieqiWinningHeading()),
          p(trans.site.manchuWinningText()),
          p(trans.site.estimatedEloInfo()),
          a(cls := "button", href := catalogueUrl("manchu"))(trans.site.manchu())
        )
      )

  def miniXiangqi(using Context) =
    page(
      title = trans.site.miniXiangqiTitle.txt(),
      description = trans.site.miniXiangqiSetupText.txt(),
      klass = "box-pad page variant",
      miniActive = true
    ):
      frag(
        h1(trans.site.miniXiangqiTitle()),
        h2(trans.site.miniXiangqiLearnToPlay()),
        div(cls := "body")(
          h2(trans.site.jieqiSetupHeading()),
          p(trans.site.miniXiangqiSetupText()),
          h2(trans.site.variantPieceMovement()),
          p(trans.site.miniXiangqiMovementText()),
          h2(trans.site.jieqiWinningHeading()),
          p(trans.site.miniXiangqiWinningText()),
          p(trans.site.miniXiangqiRankExplanation()),
          a(cls := "button", href := lobbyUrl("minixiangqi"))(trans.site.playRatedMiniXiangqi())
        )
      )

  def jieqi(using Context) =
    page(
      title = trans.site.jieqiTitle.txt(),
      description = trans.site.jieqiSetupText.txt(),
      klass = "box-pad page variant",
      jieqiActive = true
    ):
      frag(
        h1(trans.site.jieqiTitle()),
        h2(trans.site.jieqiLearnToPlay()),
        div(cls := "body")(
          h2(trans.site.jieqiSetupHeading()),
          p(trans.site.jieqiSetupText()),
          h2(trans.site.jieqiRevealHeading()),
          p(trans.site.jieqiRevealText()),
          h2(trans.site.jieqiMovementHeading()),
          p(trans.site.jieqiMovementText()),
          h2(trans.site.jieqiCapturesHeading()),
          p(trans.site.jieqiCapturesText()),
          h2(trans.site.jieqiWinningHeading()),
          p(trans.site.jieqiWinningText()),
          encyclopedia(Xiangqipedia.jieqi, trans.site.jieqi()),
          a(cls := "button", href := lobbyUrl("jieqi"))(trans.site.playRatedJieqi())
        )
      )

  def show(
      p: CmsPage.Render,
      variant: chess.variant.Variant,
      perfType: lila.rating.PerfType
  )(using Context) =
    page(
      title = s"${variant.variantTrans.txt()} • ${variant.variantTitleTrans.txt()}",
      description = variant.variantTitleTrans.txt(),
      klass = "box-pad page variant",
      active = perfType.key.some
    ).csp(_.withInlineIconFont)
      .headAppend(views.cms.alternateMarkdown(p)):
        frag(
          boxTop(h1(cls := "text", dataIcon := perfType.icon)(variant.variantTrans())),
          h2(cls := "headline")(variant.variantTitleTrans()),
          div(cls := "body expand-text")(views.cms.render(p))
        )

  def home(stats: List[lila.core.variantStats.Stats])(using ctx: Context) =
    import play.api.libs.json.Json
    import lila.xiangqi.{ GameVariant, VariantPolicy }
    def card(variant: GameVariant): Frag =
      val jungle = variant == GameVariant.Jungle
      val janggi = variant == GameVariant.Janggi
      val kingdoms = variant == GameVariant.ThreeKingdoms
      val lobby = lobbyUrl(variant.key)
      val reference =
        if jungle then Xiangqipedia.jungle
        else if janggi then Xiangqipedia.relatedGames
        else Xiangqipedia.rules
      val title = variant match
        case GameVariant.Manchu => trans.site.manchuTitle
        case GameVariant.ThreeKingdoms => trans.site.threeKingdomsTitle
        case GameVariant.Jungle => trans.site.jungleTitle
        case GameVariant.Janggi => trans.site.janggiTitle
        case _ => lila.core.i18n.I18nKey(variant.nameKey)
      val pieces = if kingdoms then
        Some(
          Json.stringify(
            Json.toJson(
              lila.threeKingdoms.Position.initial.board.zipWithIndex.flatMap: (piece, index) =>
                piece.map(p => Json.arr(lila.threeKingdoms.Location.at(index).key, p.army.color, p.role.key))
            )
          )
        )
      else None
      def preview(large: Boolean) = div(
        cls := (if large then "variant-catalogue__large-board" else "variant-catalogue__board"),
        attr("data-catalogue-board") := variant.key,
        attr("data-large") := large.toString,
        attr("data-fen") := variant.startFen,
        attr("data-pieces") := pieces,
        role := "img",
        aria.label := title.txt()
      )
      def learningLinks = frag(
        a(
          cls := "button button-metal",
          href := (if jungle then langHref(routes.Learn.jungle)
                   else langHref(routes.Cms.nativeVariant(variant.key)))
        )(
          iconTag(Icon.Book)(aria.hidden := true),
          if jungle then trans.site.learnThisVariant() else trans.site.learnMenu()
        ),
        a(cls := "variant-catalogue__wiki", href := reference)(
          "Xiangqipedia",
          iconTag(Icon.ExternalArrow)(aria.hidden := true)
        )
      )
      st.article(
        cls := "box box-pad variant-catalogue__card",
        id := variant.key,
        attr("data-catalogue-variant") := variant.key
      )(
        div(cls := "variant-catalogue__summary")(
          div(cls := "variant-catalogue__preview")(preview(false)),
          div(
            h2(cls := "variant-label")(
              span(dataIcon := lila.ui.VariantIcon(variant), aria.hidden := true),
              title()
            ),
            p(if kingdoms then trans.site.threeKingdomsShortDescription()
            else if janggi then trans.site.janggiDescription()
            else if jungle then trans.site.jungleDescription()
            else trans.site.manchuShortDescription()),
            div(cls := "variant-catalogue__actions")(
              a(cls := "button button-metal", href := s"$lobby#ai")(
                iconTag(Icon.Cogs)(aria.hidden := true),
                trans.site.variantBot()
              ),
              details(cls := "variant-catalogue__human")(
                summary(cls := "button button-metal")(
                  iconTag(SvgIcon.Challenge)(aria.hidden := true),
                  if kingdoms then trans.site.playHumans() else trans.site.playAHuman(),
                  iconTag(Icon.DownTriangle)(aria.hidden := true)
                ),
                div(cls := "variant-catalogue__human-menu")(
                  a(href := s"$lobby#friend")(trans.site.challengeAFriend()),
                  a(href := s"$lobby#hook")(trans.site.createLobbyGame())
                )
              ),
              a(cls := "button button-metal", href := s"/analysis/${variant.key}")(
                iconTag(Icon.Microscope)(aria.hidden := true),
                trans.site.analysis()
              ),
              if jungle || janggi then
                button(
                  cls := "button button-metal variant-catalogue__details-toggle",
                  tpe := "button",
                  attr("aria-expanded") := "false",
                  attr("aria-controls") := s"${variant.key}-details"
                )(
                  iconTag(Icon.Gear)(aria.hidden := true),
                  trans.site.variantDetailsAndThemes(),
                  iconTag(Icon.DownTriangle)(cls := "variant-catalogue__chevron", aria.hidden := true)
                )
              else learningLinks
            ),
            stats
              .find(s => s.variant == variant && s.total > 0)
              .map(lila.user.ui.VariantStatsUi(helpers).compact)
          )
        ),
        (jungle || janggi).option(
          div(cls := "variant-catalogue__details", id := s"${variant.key}-details", hidden)(
            div(cls := "variant-catalogue__expanded")(
              preview(true),
              div(
                p(if janggi then trans.site.janggiSetup() else trans.site.jungleSetup()),
                st.section(cls := "variant-catalogue__appearance")(
                  label(attr("for") := s"${variant.key}-style")(trans.site.gameStyle()),
                  select(id := s"${variant.key}-style"),
                  jungle.option(
                    frag(
                      label(
                        input(tpe := "checkbox", id := "jungle-coordinates"),
                        " ",
                        trans.site.jungleCoordinates()
                      ),
                      label(
                        input(tpe := "checkbox", id := "jungle-calls"),
                        " ",
                        trans.site.jungleAnimalCalls()
                      )
                    )
                  ),
                  janggi.option(
                    a(href := assetUrl("images/janggi/credits.html"))(trans.site.artworkCredits())
                  )
                ),
                p(cls := "variant-catalogue__status", role := "status"),
                div(cls := "variant-catalogue__actions")(learningLinks)
              )
            )
          )
        )
      )
    Page(trans.site.variantCatalogueTitle.txt())
      .graph(
        trans.site.variantCatalogueTitle.txt(),
        trans.site.otherVariantsIntro.txt(),
        routeUrl(routes.Cms.variantHome)
      )
      .hrefLangs(lila.ui.LangPath(routes.Cms.variantHome))
      .css("bits.variant")
      .js(esmInit("bits.variants")):
        main(cls := "page-large variant-catalogue")(
          st.header(cls := "variant-catalogue__intro")(
            h1(trans.site.variantCatalogueTitle()),
            p(trans.site.otherVariantsIntro())
          ),
          div(cls := "variant-catalogue__cards")(VariantPolicy.catalogue.map(card))
        )

  private def page(
      title: String,
      description: String,
      klass: String,
      active: Option[PerfKey] = None,
      jieqiActive: Boolean = false,
      kingdomsActive: Boolean = false,
      miniActive: Boolean = false,
      banqiActive: Boolean = false,
      jungleActive: Boolean = false,
      janggiActive: Boolean = false,
      manchuActive: Boolean = false
  )(using ctx: Context) =
    Page(title)
      .graph(title, description, Url(netBaseUrl.value + ctx.req.path))
      .headAppend(
        breadcrumb(trans.site.variantCatalogueTitle.txt(), pathUrl(langHref(routes.Cms.variantHome)), title)
      )
      .css("bits.variant")
      .js(Esm("bits.expandText"))
      .wrap: body =>
        main(cls := "page-menu")(
          lila.ui.bits.pageMenuSubnav(
            a(
              cls := List("text" -> true, "active" -> kingdomsActive),
              href := langHref(routes.Cms.nativeVariant("threeKingdoms"))
            )(
              trans.site.threeKingdoms()
            ),
            a(
              cls := List("text" -> true, "active" -> banqiActive),
              href := langHref(routes.Cms.nativeVariant("banqi"))
            )(
              trans.site.banqi()
            ),
            a(
              cls := List("text" -> true, "active" -> janggiActive),
              href := langHref(routes.Cms.nativeVariant("janggi"))
            )(trans.site.janggi()),
            a(
              cls := List("text" -> true, "active" -> jungleActive),
              href := langHref(routes.Cms.nativeVariant("jungle"))
            )(trans.site.jungleChess()),
            a(
              cls := List("text" -> true, "active" -> manchuActive),
              href := langHref(routes.Cms.nativeVariant("manchu"))
            )(
              trans.site.manchu()
            ),
            a(
              cls := List("text" -> true, "active" -> miniActive),
              href := langHref(routes.Cms.nativeVariant("minixiangqi"))
            )(
              trans.site.miniXiangqi()
            ),
            a(
              cls := List("text" -> true, "active" -> jieqiActive),
              href := langHref(routes.Cms.nativeVariant("jieqi"))
            )(
              trans.site.jieqi()
            ),
            lila.rating.PerfType.variants.map: perfKey =>
              val variant = lila.rating.PerfType.variantOf(perfKey)
              a(
                cls := List("text" -> true, "active" -> active.contains(perfKey)),
                href := routes.Cms.variant(variant.key),
                dataIcon := perfKey.perfIcon
              )(variant.variantTrans())
          ),
          div(cls := s"page-menu__content box $klass")(body)
        )
