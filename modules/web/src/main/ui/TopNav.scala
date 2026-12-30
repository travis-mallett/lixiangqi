package lila.web
package ui

import lila.ui.*
import ScalatagsTemplate.{ *, given }

final class TopNav(helpers: Helpers):
  import helpers.{ *, given }

  private val xiangqipediaUrl = "https://wiki.lixiangqi.com/index.php/Main_Page"

  private def linkTitle(url: String, name: Frag)(using ctx: Context) =
    if ctx.blind then h3(name) else a(href := url)(name)

  def apply()(using ctx: Context) =
    st.nav(id := "topnav", cls := "hover")(
      st.section(
        linkTitle(
          langHref("/"),
          frag(
            span(cls := "play")(trans.site.play()),
            span(cls := "home")("lixiangqi")
          )
        ),
        div(role := "group")(
          a(href := langHref("/") + "#pool/15+0-m90-30x3")(
            if !ctx.isAuth then frag(trans.site.ratedXiangqi(), " (", trans.site.signIn(), ")")
            else trans.site.ratedXiangqi()
          ),
          a(href := s"${langHref("/")}?any#ai", rel := "nofollow")(trans.site.playAgainstComputer()),
          Option.when(ctx.noBot):
            frag(
              a(href := langHref(routes.Tournament.home))(trans.site.tournaments()),
              a(href := langHref(routes.Swiss.home))(trans.swiss.swissTournaments())
            )
        )
      ),
      Option.when(ctx.noBot):
        val puzzlesUrl = langHref(routes.Puzzle.themes.url)
        st.section(
          linkTitle(puzzlesUrl, trans.site.practice()),
          div(role := "group")(
            a(href := puzzlesUrl)(trans.site.puzzles()),
            a(href := langHref(routes.Puzzle.course.url))(trans.site.puzzleMap()),
            a(href := langHref(routes.OpeningTrainer.home))(trans.openingTrainer.title()),
            a(href := langHref(routes.Notation.home))(trans.notation.notationTrainer())
          )
        )
      ,
      st.section(
        linkTitle(
          langHref(if ctx.noBot then routes.Learn.index else routes.Cms.variantHome),
          trans.site.learnMenu()
        ),
        div(role := "group")(
          Option.when(ctx.noBot):
            frag(
              a(href := langHref(routes.Learn.index))(trans.xiangqiLearn.xiangqiCourseTitle()),
              a(href := langHref(routes.Learn.ancientManuals))(trans.web.ancientManualsAncientManuals())
            )
          ,
          a(href := langHref(routes.Cms.variantHome))(trans.site.variants()),
          a(href := xiangqipediaUrl)(trans.site.encyclopedia()),
          a(href := langHref(routes.Study.allDefault()))(trans.site.studyMenu()),
          ctx.kid.no.option(a(href := langHref(routes.Coach.all(1)))(trans.site.coaches()))
        )
      ),
      st.section:
        val tvUrl = langHref(routes.Tv.index.url)
        frag(
          linkTitle(tvUrl, trans.site.watch()),
          div(role := "group")(
            a(href := tvUrl)(trans.web.topNavLixiangqiTV.txt()),
            a(href := routes.Tv.games)(trans.site.currentGames()),
            ctx.noBot.option(a(href := langHref(routes.Video.index))(trans.site.videoLibrary()))
          )
        )
      ,
      st.section(
        linkTitle(routes.User.list.url, trans.site.community()),
        div(role := "group")(
          a(href := routes.User.list)(trans.site.leaderboard()),
          a(href := routes.PlayerDirectory.index())(trans.broadcast.directoryPlayers()),
          ctx.me.map(me => a(href := routes.Relation.following(me.username))(trans.site.friends())),
          a(href := routes.Team.home())(trans.team.teams()),
          ctx.kid.no.option(a(href := routes.ForumCateg.index)(trans.site.forum())),
          ctx.kid.no.option(a(href := officialBlogCall())(trans.site.blog())),
          (ctx.kid.no && ctx.me.exists(_.isPatron))
            .option(a(cls := "community-patron", href := routes.Plan.index())(trans.patron.donate()))
        )
      ),
      st.section(
        linkTitle(langHref(routes.UserAnalysis.index), trans.site.tools()),
        div(role := "group")(
          a(href := langHref(routes.UserAnalysis.index))(trans.site.analysis()),
          a(href := langHref(routes.Editor.index))(trans.site.boardEditor()),
          a(href := langHref(routes.GameCatalog.index))(trans.web.topNavGamesDatabase.txt()),
          a(href := routes.Importer.importGame)(trans.site.importGame()),
          a(href := routes.Search.index())(trans.search.advancedSearch())
        )
      ),
      a(cls := "xiangqipedia", href := xiangqipediaUrl, aria.label := "Xiangqipedia")(
        span(dataIcon := Icon.Book, aria.hidden := "true"),
        "Wiki"
      )
    )
