package views

import lila.app.UiEnv.{ *, given }
export lila.web.ui.bits

val captcha = lila.web.ui.CaptchaUi(helpers)

val chat = lila.chat.ChatUi

val boardEditor = lila.web.ui.BoardEditorUi(helpers)

val setup = lila.setup.ui.SetupUi(helpers)

val gathering = lila.gathering.ui.GatheringUi(helpers)(env.web.settings.prizeTournamentMakers.get)

val learn = lila.web.ui.LearnUi(helpers)

val notation = lila.notation.ui.NotationUi(helpers)

val atomUi = lila.ui.AtomUi(helpers.routeUrl)

val irwin = lila.irwin.IrwinUi(helpers)(menu = views.mod.ui.menu)

val relation = lila.relation.ui.RelationUi(helpers)

val auth: lila.web.ui.AuthUi =
  lila.web.ui.AuthUi(helpers, flagApi)(() => env.security.externalLogin.providers.map(p => p.id -> p.name))
lazy val externalAuth: lila.security.ui.ExternalAuthUi =
  lila.security.ui.ExternalAuthUi(helpers)(account.ui.AccountPage)
val authTakex3 = lila.web.ui.AuthTakex3Ui(helpers, flagApi)

object oAuth:
  val token = lila.oauth.ui.TokenUi(helpers)(account.ui.AccountPage)
  val authorize = lila.oauth.ui.AuthorizeUi(helpers)(lightUserFallback, auth.customLogo)

val style = lila.plan.ui.PlanStyle(helpers)
val plan = lila.plan.ui.PlanUi(helpers)(style)
val planPages = lila.plan.ui.PlanPages(helpers)(lila.fishnet.FishnetLimiter.maxPerDay)

val feed =
  lila.feed.ui.FeedUi(helpers, atomUi)(title => _ ?=> site.ui.SitePage(title, "news", ""))(using
    env.executor
  )

val cms = lila.cms.ui.CmsUi(helpers)(views.mod.ui.menu("cms"))

val event = lila.event.ui.EventUi(helpers)(views.mod.ui.menu("event"))

val userTournament = lila.tournament.ui.UserTournament(helpers, tournament.ui)

object account:
  val ui: lila.pref.ui.AccountUi = lila.pref.ui.AccountUi(helpers)(
    ctx =>
      ctx.me.exists(me =>
        env.security.stepUp.confirmed(
          me.value,
          lila.security.StepUpAuth.formTarget(ctx.req.path),
          providerOnly = true
        )(using ctx.req)
      ),
    lila.security.StepUpAuth.formTarget
  )
  val pages = lila.pref.ui.AccountPages(helpers, ui, flagApi)
  val pref = lila.pref.ui.AccountPref(helpers, prefHelper, ui)
  val twoFactor = lila.pref.ui.TwoFactorUi(helpers, ui)(netConfig.domain)
  val security = lila.security.ui.AccountSecurity(helpers)(ui.AccountPage)

object forum:
  import lila.forum.ui.*
  val bits = ForumBits(helpers)
  val post = PostUi(helpers, bits)
  val categ = CategUi(helpers, bits)
  val topic = TopicUi(helpers, bits, post)(
    captcha.apply,
    lila.msg.MsgPreset.forumDeletion.presets
  )

val timeline = lila.timeline.ui.TimelineUi(helpers)

val video = lila.video.ui.VideoUi(helpers)
val videoAdmin = lila.video.ui.VideoAdminUi(helpers)

val gameSearch = lila.gameSearch.ui.GameSearchUi(helpers)(views.game.widgets(_))

val storm = lila.storm.ui.StormUi(helpers)

val racer = lila.racer.ui.RacerUi(helpers)

val challenge = lila.challenge.ui.ChallengeUi(helpers)

val dev = lila.web.ui.DevUi(helpers)(views.mod.ui.menu)

def mobile(p: lila.cms.CmsPage.Render)(using Context) =
  lila.web.ui.mobile(helpers)(cms.render(p))

val recap = lila.recap.ui.RecapUi(helpers)
