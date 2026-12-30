package lila.web
package ui

import play.api.i18n.Lang

import lila.core.i18n.I18nModule
import lila.core.report.ScoreThresholds
import lila.ui.*

import ScalatagsTemplate.{ *, given }

object layout:
  private[web] def metaCsp(value: String): Frag =
    meta(attr("http-equiv") := "Content-Security-Policy", content := value)

  private[web] def blindModeForm(path: String, blind: Boolean, label: String): Frag =
    form(id := "blind-mode", action := routes.Main.toggleBlindMode, method := "POST")(
      input(tpe := "hidden", name := "enable", value := (if blind then "0" else "1")),
      input(tpe := "hidden", name := "redirect", value := path),
      button(id := "nvui-button", tpe := "submit")(label),
      blind.option(
        frag(
          "\u00a0-\u00a0",
          a(href := routes.Cms.lonePage(lila.core.id.CmsPageKey("blind-mode-tutorial")))(
            "Blind mode tutorial"
          )
        )
      )
    )

final class layout(helpers: Helpers, assetHelper: lila.web.ui.AssetFullHelper)(
    reportScoreThreshold: () => ScoreThresholds,
    reportScore: () => Int
):
  import helpers.{ *, given }
  import assetHelper.{ netConfig, cashTag, siteName }

  val doctype = raw("<!DOCTYPE html>")
  def htmlTag(using lang: Lang) = htmlTagFor(lang.code)
  def htmlTagFor(language: String) =
    html(st.lang := language, dir := lila.core.i18n.isRightToLeft(Lang(language)).option("rtl"))
  val topComment = raw("""<!-- Lixiangqi is open source! See https://lixiangqi.com/source -->""")
  val charset = raw("""<meta charset="utf-8">""")
  val viewport = raw:
    """<meta name="viewport" content="width=device-width,initial-scale=1,minimum-scale=1,viewport-fit=cover">"""
  def metaCsp(csp: ContentSecurityPolicy.Rendered): Frag = layout.metaCsp(csp.meta)

  def systemThemeScript(nonce: Option[Nonce]) =
    embedJsUnsafe(
      "if (window.matchMedia('(prefers-color-scheme: light)')?.matches) " +
        "document.documentElement.classList.add('light');"
    )(nonce)

  // A synchronous head script after the stylesheets also holds Gecko's parser here
  // until CSS is ready. In particular, extension layout reads must not expose the body
  // before its styles load (Mozilla bug 1459305).
  def documentSetup(nonce: Optionce) = embedJsUnsafe(
    "window.site={load:new Promise(function(resolve){document.addEventListener('DOMContentLoaded',resolve)})};"
  )(nonce)
  val noTranslate = raw("""<meta name="google" content="notranslate">""")

  private def fontPreload(path: String) = preload(assetUrl(s"font/$path"), "font", true, "font/woff2".some)

  def fontsPreload = frag(
    fontPreload("lichess.woff2"),
    fontPreload("noto-sans-latin.woff2"),
    fontPreload("roboto-latin.woff2")
  )

  def allNotifications(challenges: Int, notifs: Int)(using Translate) =
    val challengeTitle = trans.challenge.challengesX.txt(challenges)
    val notifTitle = trans.site.notificationsX.txt(notifs)
    spaceless:
      s"""
<div>
  <button id="challenge-toggle" class="toggle link" type="button">
    <span title="$challengeTitle" role="status" aria-label="$challengeTitle" class="data-count" data-count="$challenges" data-icon="${SvgIcon.Challenge}"></span>
  </button>
  <div id="challenge-app" class="dropdown"></div>
</div>
<div>
  <button id="notify-toggle" class="toggle link" type="button">
    <span title="$notifTitle" role="status" aria-label="$notifTitle" class="data-count" data-count="$notifs" data-icon="${Icon.BellOutline}"></span>
  </button>
  <div id="notify-app" class="dropdown"></div>
</div>"""

  def clinput(using ctx: Context) =
    val label = trans.search.search.txt()
    div(id := "clinput")(
      a(cls := "link", dataIcon := Icon.Search),
      input(
        spellcheck := "false",
        autocomplete := ctx.blind.toString,
        aria.label := label,
        placeholder := label,
        enterkeyhint := "search"
      )
    )

  val warnNoAutoplay =
    div(id := "warn-no-autoplay")(
      a(dataIcon := Icon.Mute, targetBlank, href := s"${routes.Main.faq}#autoplay")
    )

  def botImage(using Translate) = img(
    src := staticAssetUrl("images/icons/bot.webp"),
    title := trans.web.layoutRobotXiangqi.txt(),
    style := "display:inline;width:34px;height:34px;vertical-align:top;margin-right:5px;vertical-align:text-top"
  )

  val manifests = raw("""<link rel="manifest" href="/manifest.json">""")
  val noRobots = raw("""<meta content="noindex,nofollow" name="robots">""")

  val favicons = raw:
    s"""<link id="favicon" rel="icon" type="image/png" sizes="96x96" href="$assetBaseUrl/assets/logo/favicon.png">""" +
      s"""<link rel="apple-touch-icon" sizes="180x180" href="$assetBaseUrl/assets/apple-touch-icon.png">"""

  def blindModeForm(using ctx: Context) =
    val btnText =
      if ctx.blind
      then trans.site.disableBlindMode.txt()
      else s"${trans.site.accessibility.txt()} - ${trans.site.enableBlindMode.txt()}"
    layout.blindModeForm(ctx.req.path, ctx.blind, btnText)

  def zenZone(using Translate) = spaceless:
    s"""
<div id="zenzone">
  <a href="/" class="zen-home"></a>
  <a data-icon="${Icon.Checkmark}" id="zentog" class="text fbt active">${trans.preferences.zenMode
        .txt()}</a>
</div>"""

  def dasher(me: User)(using ctx: Context) =
    div(cls := "dasher")(
      button(id := "user_tag", cls := "toggle link")(
        span(me.username),
        ctx.kid.no.option(me.pictureUrl).flatten.map(url => img(src := url, alt := ""))
      ),
      div(id := "dasher_app", cls := "dropdown")
    )

  def anonDasher(using ctx: Context) =
    val prefs = trans.preferences.preferences.txt()
    frag(
      div(cls := "signin-or-signup")(
        a(
          href := s"${routes.Auth.login.url}?referrer=${ctx.req.path}",
          cls := "button button-empty signin",
          testId("login")
        )(
          trans.site.signIn()
        )
      ),
      div(cls := "dasher")(
        button(cls := "toggle anon link", title := prefs, aria.label := prefs, dataIcon := Icon.Gear),
        div(id := "dasher_app", cls := "dropdown")
      )
    )

  def sitePreload(i18nMods: List[I18nModule.Selector], modules: EsmList)(using ctx: Context) =
    val i18nModules = i18nMods.map(mod => s"i18n/${mod(I18nModule)}.${ctx.lang.code}")
    scriptsPreload(i18nModules ::: "site" :: modules.map(_.map(_.key)).flatten)

  def scriptsPreload(keys: List[String]) =
    frag(cashTag, assetHelper.manifest.jsAndDeps("manifest" :: keys).map(jsTag))

  private def jsTag(name: String): Frag =
    script(tpe := "module", src := staticCompiledUrl(name))

  def modulesInit(modules: EsmList, nonce: Optionce) =
    modules.flatMap(_.map(_.init(nonce))) // in body

  def inlineJs(nonce: Nonce, modules: EsmList = Nil): Frag =
    val code =
      (Esm("site").some :: modules)
        .flatMap(_.flatMap(m => assetHelper.manifest.inlineJs(m.key).map(js => s"(function(){${js}})()")))
        .mkString(";")
    embedJsUnsafe(code)(nonce.some)

  private def hrefLang(langStr: String, path: String) =
    link(rel := "alternate", attr("hreflang") := langStr, href := s"$netBaseUrl$path")

  def hrefLangs(path: LangPath)(using ctx: Context): Frag =
    frag(
      lila.ui.PageLinks
        .alternatesForRequest(path.value, ctx.req.path)
        .map((language, url) => hrefLang(language, url))
    )

  def pageZoom(using ctx: Context): Int = {
    def oldZoom = ctx.req.session.get("zoom2").flatMap(_.toIntOption).map(_ - 100)
    ctx.req.cookies
      .get("zoom")
      .map(_.value)
      .flatMap(_.toIntOption)
      .orElse(oldZoom)
      .filter(0 <=)
      .filter(100 >=)
  } | 80

  def dailyNewsAtom(using Translate) = link(
    href := routes.Feed.atom,
    st.title := trans.web.layoutLixiangqiUpdatesFeed.txt(),
    tpe := "application/atom+xml",
    rel := "alternate"
  )

  val dataVapid = attr("data-vapid")
  def dataSocketDomains = attr("data-socket-domains") := netConfig.socketDomains.mkString(",")
  val dataNonce = attr("data-nonce")
  val dataAnnounce = attr("data-announce")
  val dataSoundSet = attr("data-sound-set")
  val dataMusicSet = attr("data-music-set")
  val dataUiTheme = attr("data-ui-theme")
  val dataColorScheme = attr("data-color-scheme")
  val dataDirection = attr("data-direction")
  val dataBoard = attr("data-board")
  val dataPieceSet = attr("data-piece-set")
  val dataAssetUrl = attr("data-asset-url") := netConfig.assetBaseUrl.value
  val dataAssetVersion = attr("data-asset-version")

  val networkAlert = a(id := "network-status", cls := "link text", dataIcon := Icon.ChasingArrows)

  private val spaceRegex = """\s{2,}+""".r
  def spaceless(html: String) = raw(spaceRegex.replaceAllIn(html.replace("\\n", ""), ""))

  def lichessFontFaceCss = spaceless:
    s"""
<style>
  @font-face {
    font-family: 'lichess';
    font-display: block;
    src: url('${assetUrl("font/lichess.woff2")}') format('woff2')
  }
</style>"""

  def bottomHtml(using ctx: Context) = frag(
    ctx.me
      .exists(_.enabled.yes)
      .option(
        div(id := "friend_box")(
          div(cls := "friend_box_title")(
            trans.site.nbFriendsOnline.plural(0, iconTag(Icon.UpTriangle))
          ),
          div(cls := "content_wrap none")(
            div(cls := "content list")
          )
        )
      ),
    Option.when(netConfig.socketDomains.nonEmpty)(networkAlert)
  )

  object siteHeader:

    private def topnavToggle(using PageContext) =
      frag(
        input(
          tpe := "checkbox",
          id := "tn-tg",
          cls := "topnav-toggle fullscreen-toggle",
          attr("autocomplete") := "off",
          attr("aria-controls") := "topnav",
          aria.label := trans.web.layoutNavigation.txt()
        ),
        label(`for` := "tn-tg", cls := "fullscreen-mask"),
        label(`for` := "tn-tg", cls := "hbg")(span(cls := "hbg__in"))
      )

    private def privileges(using Context) =
      if Granter.opt(_.SeeReport) then
        val threshold = reportScoreThreshold()
        val maxScore = reportScore()
        a(
          cls := List(
            "link data-count report-maxScore link-center" -> true,
            "report-maxScore--high" -> (maxScore > threshold.high),
            "report-maxScore--low" -> (maxScore <= threshold.mid)
          ),
          title := trans.web.layoutModeration.txt(),
          href := routes.Report.list,
          dataCount := maxScore,
          dataIcon := Icon.Agent
        ).some
      else if Granter.opt(_.PublicChatView) then
        a(
          cls := "link",
          title := trans.web.layoutModeration.txt(),
          href := routes.Mod.publicChat,
          dataIcon := Icon.Agent
        ).some
      else
        (Granter.opt(_.Pages) || Granter.opt(_.ManageEvent)).option(
          a(
            cls := "link",
            title := trans.web.layoutContent.txt(),
            href := Granter.opt(_.Pages).option(routes.Cms.index).orElse(routes.Event.manager().some),
            dataIcon := Icon.InkQuill
          )
        )

    private def teamRequests(nb: Int)(using Translate) =
      Option.when(nb > 0):
        a(
          cls := "link data-count link-center",
          href := routes.Team.requests,
          dataCount := nb,
          dataIcon := Icon.Group,
          title := trans.team.teams.txt()
        )

    def apply(
        isAppealUser: Boolean,
        challenges: Int,
        notifications: Int,
        error: Boolean,
        topnav: Frag
    )(using ctx: PageContext) =
      header(id := "top")(
        div(cls := "site-title-nav")(
          (!isAppealUser).option(topnavToggle),
          a(cls := "site-title", href := langHref("/"), testId("site-title"))(
            if ctx.kid.yes then span(title := trans.site.kidMode.txt(), cls := "kiddo")(":)")
            else ctx.isBot.option(botImage),
            div(cls := "site-icon")(lila.ui.bits.logo),
            div(cls := "site-name")(
              span(cls := "site-name__primary")(siteName),
              span(cls := "site-name__subtitle")(trans.web.layoutLi.txt())
            )
          ),
          (!isAppealUser).option(topnav),
          ctx.blind.option(h2(trans.web.layoutNavigation.txt()))
        ),
        div(cls := "site-buttons")(
          warnNoAutoplay,
          (!isAppealUser).option(clinput),
          privileges,
          teamRequests(ctx.teamNbRequests),
          if isAppealUser then
            postForm(action := routes.Auth.logout):
              submitButton(cls := "button button-red link")(trans.site.logOut())
          else
            ctx.me
              .map: me =>
                frag(allNotifications(challenges, notifications), dasher(me))
              .getOrElse:
                error.not.option(anonDasher)
        )
      )
