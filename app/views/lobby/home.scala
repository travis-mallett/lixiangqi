package views.lobby

import play.api.libs.json.{ JsObject, Json }

import lila.app.UiEnv.{ *, given }
import lila.app.mashup.Preload
import lila.app.mashup.Preload.Homepage

object home:

  private def globalChatCard(using ctx: Context) =
    val path = lila.core.msg.GlobalRoom.path
    st.section(
      cls := "lobby__global-chat lobby__rail-card",
      attr("data-nosnippet").empty,
      aria.label := trans.inbox.globalChat.txt()
    )(
      h2(cls := "lobby__rail-title")(
        iconTag(Icon.BubbleSpeech),
        span("LiXiangQi ", trans.inbox.globalChat()),
        a(href := path, aria.label := trans.inbox.openInInbox.txt(), title := trans.inbox.openInInbox.txt())(
          iconTag(Icon.ExternalArrow)
        )
      ),
      div(
        cls := "lobby__global-chat__room",
        attr("data-auth") := ctx.isAuth.toString,
        attr("data-error") := trans.inbox.error.txt()
      ),
      ctx.isAnon.option(
        a(cls := "lobby__global-chat__signin", href := routes.Auth.login)(trans.site.signIn())
      )
    )

  def apply(homepage: Homepage)(using ctx: Context) =
    import homepage.*
    val variantTvName = lila.core.i18n.I18nKey(variantTv.nameKey).txt()
    val donateLink =
      a(cls := "lobby__support-link", href := routes.Plan.index())(
        iconTag(patronIconChar),
        span(cls := "lobby__support-link__text")(
          strong(trans.patron.donate()),
          span(trans.patron.becomePatron())
        )
      )
    val offerVariants = JsObject:
      lila.xiangqi.GameVariant.values.toSeq.map: variant =>
        variant.key -> Json.obj(
          "name" -> lila.core.i18n.I18nKey(variant.nameKey).txt(),
          "icon" -> variant.symbol
        )
    val homeUrl = routeUrl(routes.Lobby.home)
    val title = trans.site.playXiangqiOnline.txt()
    Page(title)
      .preloadImage(assetUrl("images/homepage/rated-landscape.webp"))(helpers)
      .headAppend(
        structuredData(
          Json.obj(
            "@context" -> "https://schema.org",
            "@type" -> "WebSite",
            "name" -> siteName,
            "alternateName" -> "li象棋",
            "url" -> homeUrl.value
          )
        )
      )
      .i18n(_.variant)
      .i18n(_.threeKingdoms)
      .i18n(_.inbox)
      .i18n(_.challenge)
      .js(
        PageModule(
          "lobby",
          Json
            .obj(
              "data" -> data,
              "pools" -> lila.pool.PoolList.json,
              "homePools" -> lila.pool.PoolList.homepageJson,
              "puzzleThemesUrl" -> langHref(routes.Puzzle.themes),
              "puzzleMapUrl" -> langHref(routes.Puzzle.course),
              "waitingToStart" -> trans.storm.waitingToStart.txt(),
              "offerVariants" -> offerVariants
            )
            .add("hasUnreadLichessMessage", hasUnreadLichessMessage)
            .add("bots", Granter.opt(_.Beta))
            .add("playban", playban.map(lila.playban.TempBan.lobbyJson))
        )
      )
      .js(
        List((variantTv == lila.xiangqi.GameVariant.ThreeKingdoms).option(esmInit("threeKingdoms.mini")))
      )
      .css("lobby")
      .graph(
        OpenGraph(
          image = staticAssetUrl("logo/lixiangqi-card.png").some,
          title = title,
          url = homeUrl,
          description = trans.site.playXiangqiOnlineDescription.txt()
        )
      )
      .hrefLangs(lila.ui.LangPath("/")):
        main(
          attr("aria-labelledby") := "lobby-title",
          cls := List(
            "lobby" -> true,
            "lobby-nope" -> (playban.isDefined || currentGame.isDefined || hasUnreadLichessMessage)
          )
        )(
          h1(id := "lobby-title", cls := "lobby__heading")(title),
          st.aside(cls := "lobby__left-rail", attr("aria-label") := trans.site.activityAndSupport.txt())(
            st.section(
              cls := "lobby__site-stats lobby__rail-card",
              attr("aria-label") := trans.site.siteStatistics.txt()
            )(
              div(cls := "lobby__site-counters", attr("data-nosnippet").empty)
            ),
            st.section(
              cls := "lobby__tv lobby__rail-card",
              attr("aria-labelledby") := "lobby-tv-title",
              attr("data-mini-game-animation") := ctx.pref.animationMillis
            )(
              h2(id := "lobby-tv-title", cls := "lobby__rail-title")(
                iconTag(Icon.AnalogTv),
                a(href := routes.Tv.index)(trans.site.xiangqiTvHome())
              ),
              div(cls := "lobby__tv__game", attr("data-nosnippet").empty)(
                featured.fold[Frag](p(cls := "box__pad", role := "status")(trans.site.noGameFound())): game =>
                  views.game.mini(
                    Pov.naturalOrientation(game),
                    tvChannel = Some("xiangqi"),
                    replayFinished = true,
                    showClocks = false
                  )
              ),
              h3(cls := "lobby__rail-title")(
                iconTag(lila.ui.VariantIcon(variantTv)),
                a(href := routes.Tv.onChannel(variantTv.key))(variantTvName)
              ),
              div(
                cls := "lobby__tv__variant",
                attr("data-nosnippet").empty,
                attr("data-stream-url") := s"/tv/${variantTv.key}/feed?bc=1",
                attr("data-omit-captures") := "true"
              )(
                variantTvGame.fold[Frag](p(cls := "box__pad", role := "status")(trans.site.noGameFound())):
                  case Preload.VariantTvGame.Standard(game) =>
                    views.game.mini(
                      Pov.naturalOrientation(game),
                      tvChannel = Some(variantTv.key),
                      replayFinished = true,
                      showClocks = false
                    )
                  case Preload.VariantTvGame.ThreeKingdoms(game) =>
                    views.threeKingdoms.televisionCard(
                      lila.threeKingdoms.GamePreview(game.id, game.position, game.seats)
                    )
              )
            ),
            donateLink
          ),
          div(cls := "lobby__main-rails")(
            div(cls := "lobby__center-rail")(
              st.section(
                cls := "lobby__standard",
                attr("aria-label") := trans.site.standardXiangqiHome.txt()
              )(
                views.lobby.preload.table,
                currentGame
                  .map(bits.currentGameInfo)
                  .orElse(hasUnreadLichessMessage.option(bits.showUnreadLichessMessage))
                  .orElse(playban.map(bits.playbanInfo))
              ),
              variants(),
              blogPosts.nonEmpty.option(views.ublog.ui.homeCarousel(blogPosts))
            ),
            st.aside(cls := "lobby__right-rail", attr("aria-label") := trans.site.communityHighlights.txt())(
              div(cls := "lobby__community-top")(
                bits.homepageLeaderboard(leaderboard, leaderboardFlags, personal),
                upcomingTournament.map(bits.upcomingTournament)
              ),
              ctx.kid.no.option(globalChatCard)
            )
          ),
          lastUpdates.nonEmpty.option(
            st.section(
              cls := "lobby__feed lobby__rail-card",
              attr("aria-labelledby") := "lobby-updates-title",
              attr("data-nosnippet").empty
            )(
              h2(id := "lobby-updates-title", cls := "lobby__feed__title")(
                a(href := routes.Feed.index(1))(
                  iconTag(Icon.RssFeed),
                  trans.site.updates()
                ),
                a(cls := "more", href := routes.Feed.index(1))(trans.site.more(), " ›")
              ),
              views.feed.lobbyUpdates(lastUpdates)
            )
          ),
          st.footer(cls := "lobby__footer", attr("aria-label") := trans.site.siteLinks.txt())(
            a(href := "/about")(trans.site.aboutX("LiXiangQi")),
            a(href := routes.Main.faq)(trans.faq.faqAbbreviation()),
            a(href := routes.Cms.tos)(trans.site.termsOfService()),
            a(href := "/privacy")(trans.site.privacy()),
            a(href := routes.Cms.source)(trans.site.sourceCode()),
            a(href := routes.Cms.menuPage(lila.core.id.CmsPageKey("friendly-sites")))(
              trans.web.friendlySites()
            ),
            a(href := "/ads")(trans.site.blockAds()),
            a(href := "https://discord.gg/rUFqhX7SzJ", target := "_blank")(trans.web.lobbyDiscord.txt())
          )
        )
