package lila.web
package ui

import lila.core.id.CmsPageKey
import lila.ui.*

import ScalatagsTemplate.{ *, given }

final class SitePages(helpers: Helpers):
  import helpers.{ *, given }

  def SitePage(title: String, active: String, contentCls: String = "")(using Context): Page =
    Page(title).wrap: body =>
      main(cls := "page-menu")(
        menu(active),
        div(cls := s"page-menu__content $contentCls")(body)
      )

  def menu(active: String)(using Translate) =
    val sep = div(cls := "sep")
    val external = frag(" ", iconTag(Icon.ExternalArrow))
    def activeCls(c: String) = cls := active.activeO(c)
    lila.ui.bits.pageMenuSubnav(
      a(activeCls("about"), href := "/about")(trans.site.aboutX("lixiangqi")),
      a(activeCls("news"), href := routes.Feed.index(1))(trans.web.sitePagesLixiangqiUpdates.txt()),
      a(activeCls("faq"), href := routes.Main.faq)(trans.faq.faqAbbreviation()),
      a(activeCls("contact"), href := routes.Main.contact)(trans.contact.contact()),
      a(activeCls("tos"), href := routes.Cms.tos)(trans.site.termsOfService()),
      a(activeCls("privacy"), href := "/privacy")(trans.site.privacy()),
      a(activeCls("trafficPrivacy"), href := "/privacy/traffic")(
        lila.core.i18n.I18nKey("traffic:privacyTitle")()
      ),
      a(activeCls("title"), href := routes.TitleVerify.index)(trans.site.titleVerification()),
      sep,
      a(activeCls("friendly-sites"), href := routes.Cms.menuPage(CmsPageKey("friendly-sites")))(
        trans.web.friendlySites()
      ),
      a(activeCls("source"), href := routes.Cms.source)(trans.site.sourceCode()),
      a(activeCls("help"), href := routes.Cms.help)(trans.site.contribute()),
      a(activeCls("changelog"), href := routes.Cms.menuPage(CmsPageKey("changelog")))(
        trans.web.sitePagesChangelog.txt()
      ),
      a(activeCls("thanks"), href := "/thanks")(trans.site.thankYou()),
      sep,
      a(activeCls("webmasters"), href := routes.Main.webmasters)(trans.site.webmasters()),
      a(activeCls("database"), href := routes.GameCatalog.index)(trans.site.database()),
      a(activeCls("api"), href := "/api")("API", external),
      sep,
      a(activeCls("lag"), href := routes.Main.lag)(trans.lag.isLichessLagging()),
      a(activeCls("ads"), href := "/ads")(trans.site.blockAds())
    )

  def webmasters(pieceNames: List[String])(using Context) =
    def parameters(extra: Modifier*) = frag(
      p(trans.web.sitePagesParameters.txt()),
      ul(
        li(strong("boardTheme"), ": xiangqi"),
        li(strong("pieceSet"), ": ", pieceNames.mkString(", ")),
        li(strong("uiTheme"), ": light, dark, system"),
        extra
      )
    )
    SitePage(
      title = trans.site.webmasters.txt(),
      active = "webmasters",
      contentCls = "page force-ltr"
    ).css("bits.page")
      .csp(_.copy(frameSrc = "'self'" :: Nil)):
        frag(
          st.section(cls := "box box-pad developers")(
            h1(cls := "box__top")("HTTP API"),
            p(
              "Lixiangqi exposes a RESTish HTTP/JSON API that you are welcome to use. Read the ",
              a(href := "/api")("HTTP API documentation"),
              "."
            )
          ),
          br,
          st.section(cls := "box box-pad developers") {
            val args =
              """style="width: 400px; max-width: 100%; height: 520px; border: 0;""""
            frag(
              a(href := "#embed-tv")(
                h1(cls := "box__top", id := "embed-tv")(trans.web.sitePagesEmbedLixiangqiTVInYourSite.txt())
              ),
              div(cls := "body")(
                div(cls := "center")(
                  raw(s"""<iframe src="/tv/frame?boardTheme=xiangqi&uiTheme=dark" $args></iframe>""")
                ),
                p(trans.web.sitePagesAddTheFollowingHTMLToYourSite.txt()),
                copyMeInput(
                  s"""<iframe src="$netBaseUrl/tv/frame?boardTheme=xiangqi&uiTheme=dark" $args></iframe>"""
                ),
                parameters(),
                p(
                  "You can also show a specific TV channel by adding its key to the URL, corresponding to the channels available at ",
                  a(href := "/tv")(s"$netBaseUrl/tv"),
                  ". If no key is included, the leading ranked Xiangqi game will be shown."
                ),
                copyMeInput(
                  s"""<iframe src="$netBaseUrl/tv/computer/frame?boardTheme=xiangqi&uiTheme=dark" $args></iframe>"""
                )
              )
            )
          },
          br,
          st.section(cls := "box box-pad developers") {
            val args =
              """style="width: 400px; max-width: 100%; height: 520px; border: 0;""""
            frag(
              a(href := "#embed-puzzle")(
                h1(cls := "box__top", id := "embed-puzzle")(
                  trans.web.sitePagesEmbedTheDailyPuzzleInYourSite.txt()
                )
              ),
              div(cls := "body")(
                div(cls := "center")(
                  raw(s"""<iframe src="/training/frame?boardTheme=xiangqi&uiTheme=dark" $args></iframe>""")
                ),
                p(trans.web.sitePagesAddTheFollowingHTMLToYourSite.txt()),
                copyMeInput(
                  s"""<iframe src="$netBaseUrl/training/frame?boardTheme=xiangqi&uiTheme=dark" $args></iframe>"""
                ),
                parameters(),
                p(trans.web.sitePagesTheTextIsAutomaticallyTranslatedToYour.txt())
              )
            )
          },
          br,
          st.section(cls := "box box-pad developers") {
            frag(
              a(href := "#embed-study")(
                h1(cls := "box__top", id := "embed-study")(
                  trans.web.sitePagesEmbedAXiangqiAnalysisInYourSite.txt()
                )
              ),
              div(cls := "body")(
                p(
                  "Create ",
                  a(href := routes.Study.allDefault())(trans.web.sitePagesAStudy.txt()),
                  ", then click the share button to get the HTML code for the current chapter."
                ),
                parameters(),
                p(trans.web.sitePagesTheTextIsAutomaticallyTranslatedToYour.txt())
              )
            )
          },
          br,
          st.section(cls := "box box-pad developers") {
            frag(
              a(href := "#embed-game")(
                h1(cls := "box__top", id := "embed-game")(
                  trans.web.sitePagesEmbedAXiangqiGameInYourSite.txt()
                )
              ),
              div(cls := "body")(
                p(
                  "On a game analysis page, click the ",
                  em("FEN & PGN"),
                  " tab at the bottom, then ",
                  "\"",
                  em(trans.site.embedInYourWebsite(), "\".")
                ),
                parameters(),
                p(trans.web.sitePagesTheTextIsAutomaticallyTranslatedToYour.txt())
              )
            )
          },
          br,
          st.section(cls := "box box-pad developers", id := "broadcast") {
            frag(
              a(href := "#embed-broadcast")(
                h1(cls := "box__top", id := "embed-broadcast")(
                  trans.web.sitePagesEmbedABroadcastInYourSite.txt()
                )
              ),
              div(cls := "body")(
                p(
                  trans.web.sitePagesOnABroadcastPageSelectTheEmbed.txt()
                ),
                parameters(),
                p(trans.web.sitePagesTheTextIsAutomaticallyTranslatedToYour.txt())
              )
            )
          },
          br,
          st.section(cls := "box box-pad developers", id := "analysis") {
            val args = """style="width: 400px; max-width: 100%; height: 520px; border: 0;""""
            val iframe =
              s"""<iframe src="$netBaseUrl/embed/xiangqi" $args></iframe>"""
            frag(
              a(href := "#embed-analysis")(
                h1(cls := "box__top", id := "embed-analysis")(trans.web.sitePagesEmbedAnAnalysisBoard.txt())
              ),
              div(cls := "body")(
                div(cls := "center")(raw(s"""<iframe src="/embed/xiangqi" $args></iframe>""")),
                p(
                  "Embeds the ",
                  a(href := langHref(routes.UserAnalysis.index))(
                    trans.web.sitePagesXiangqiAnalysisBoard.txt()
                  ),
                  " as a standalone viewer."
                ),
                copyMeInput(iframe),
                parameters(
                  li(strong("fen"), ": custom initial position as a URL-encoded FEN"),
                  li(strong("color"), ": initial orientation, either black or red")
                ),
                div(
                  "Example using a custom initial position:",
                  copyMeInput:
                    s"""<iframe src="$netBaseUrl/embed/xiangqi?fen=rnbakab1r/9/1c4nc1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RNBAKABNR%20w%20-%20-%202%202" $args></iframe>"""
                ),
                p(trans.web.sitePagesTheTextIsAutomaticallyTranslatedToYour.txt())
              )
            )
          }
        )

  def source(title: String, rendered: Frag, version: Option[WebConfig.LilaVersion])(using
      Context
  ) =
    SitePage(title = title, active = "source", contentCls = "page force-ltr")
      .css("bits.source")
      .js(esmInitBit("setAssetInfo")):
        frag(
          st.section(cls := "box")(
            h1(cls := "box__top")(title),
            table(cls := "slist slist-pad", id := "version")(
              thead(
                tr(
                  th(trans.web.sitePagesCurrentVersions.txt()),
                  th(colspan := 2)("Last boot: ", momentFromNow(lila.common.Uptime.startedAt))
                )
              ),
              tbody(
                version.map: v =>
                  tr(
                    td(
                      span(trans.web.sitePagesServer.txt()),
                      timeTag(v.date),
                      span(a(href := s"https://github.com/travis-mallett/lixiangqi/commits/${v.commit}"):
                        pre(v.commit.take(7)))
                    ),
                    td(v.message),
                    td:
                      a(href := s"https://github.com/travis-mallett/lixiangqi/compare/${v.commit}...master"):
                        pre("...")
                  ),
                tr(
                  td(
                    trans.web.sitePagesAssets.txt(),
                    timeTag(id := "asset-version-date"),
                    span(a(id := "asset-version-commit")(pre))
                  ),
                  td(id := "asset-version-message"),
                  td(a(id := "asset-version-upcoming")(pre("...")))
                )
              )
            )
          ),
          st.section(cls := "box box-pad body")(rendered)
        )

  def lag(using Context) =
    import trans.lag as trl
    SitePage(title = trans.web.sitePagesIsLixiangqiLagging.txt(), active = "lag")
      .css("bits.lag")
      .js(esmInit("chart.lag")):
        div(cls := "box box-pad lag")(
          h1(cls := "box__top")(
            trl.isLichessLagging(),
            span(cls := "answer short")(
              span(cls := "waiting")(trl.measurementInProgressThreeDot()),
              span(cls := "nope-nope none")(trl.noAndYourNetworkIsGood()),
              span(cls := "nope-yep none")(trl.noAndYourNetworkIsBad()),
              span(cls := "yep none")(trl.yesItWillBeFixedSoon())
            )
          ),
          div(cls := "answer long")(
            trl.andNowTheLongAnswerLagComposedOfTwoValues()
          ),
          div(cls := "sections")(
            st.section(cls := "server")(
              h2(trl.lichessServerLatency()),
              div(cls := "meter")(canvas(cls := "server-chart")),
              p(
                trl.lichessServerLatencyExplanation()
              )
            ),
            st.section(cls := "network")(
              h2(trl.networkBetweenLichessAndYou()),
              div(cls := "meter")(canvas(cls := "network-chart")),
              p(
                trl.networkBetweenLichessAndYouExplanation()
              )
            )
          ),
          div(cls := "last-word")(
            p(trl.youCanFindTheseValuesAtAnyTimeByClickingOnYourUsername()),
            h2(trl.lagCompensation()),
            p(trl.lagCompensationExplanation())
          )
        )

  def getFishnet(using Translate) =
    Page(trans.web.sitePagesFishnetAPIKeyRequest.txt())
      .csp(_.withGoogleForm):
        main:
          iframe(
            src := "https://docs.google.com/forms/d/e/1FAIpQLSeGgDHgWGP0uobQknF92eCMXqebyNBTyzJoJqbeGjRezlbWOw/viewform?embedded=true",
            style := "width:100%;height:1400px",
            st.frameborder := 0,
            frame.credentialless
          )(spinner)

  def errorPage(using Translate) =
    Page(trans.web.sitePagesInternalServerError.txt()):
      main(cls := "page-small box box-pad")(
        h1(cls := "box__top")(trans.web.sitePagesSomethingWentWrongOnThisPage.txt()),
        p(
          trans.web.sitePagesReportIfProblemPersists(
            a(href := s"${routes.Main.contact}#help-error-page")(trans.web.sitePagesReportTheBug.txt())
          )
        )
      )
