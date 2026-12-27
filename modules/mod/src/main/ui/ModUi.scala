package lila.mod
package ui

import play.api.data.Form

import lila.core.perf.UserWithPerfs
import lila.core.perm.Permission
import lila.ui.*

import lila.report.Mod

import ScalatagsTemplate.{ *, given }

final class ModUi(helpers: Helpers):
  import helpers.{ *, given }

  def impersonate(user: User)(using Translate) =
    div(id := "impersonate")(
      div(cls := "meat")("You are impersonating ", userLink(user, withOnline = false)),
      div(cls := "actions"):
        postForm(action := routes.Mod.impersonate("-")):
          submitButton(cls := "button button-empty")(trans.web.modQuit.txt())
    )

  def gdprEraseButton(u: User)(using Context) =
    val allowed = u.marks.clean || Granter.opt(_.Admin)
    submitButton(
      cls := (!allowed).option("disabled"),
      title := {
        if allowed
        then "Definitely erase everything about this user"
        else "This user has some history, only admins can erase"
      },
      (!allowed).option(disabled)
    )("GDPR erasure")

  def logs(
      logs: List[lila.mod.Modlog],
      mod: Option[Mod],
      whichMod: Option[UserStr],
      artifactId: Option[String]
  )(using
      Context
  ) =
    Page(trans.web.modModLogs.txt()).css("mod.misc"):
      main(cls := "page-menu modMenu")(
        menu("log"),
        div(id := "modlog_table", cls := "page-menu__content box")(
          boxTop(cls := "box__top")(
            h1(mod.fold(frag(trans.web.modAllLogs.txt()))(of => span("Logs of ", userLink(of.user)))),
            Granter
              .opt(_.Admin)
              .option:
                div(cls := "box__top__actions")(
                  st.form(cls := "search", action := routes.Mod.log())(
                    input(
                      st.name := "id",
                      value := artifactId,
                      placeholder := trans.web.modFilterById.txt()
                    )
                  ),
                  st.form(cls := "search", action := routes.Mod.log())(
                    input(
                      st.name := "mod",
                      value := whichMod,
                      placeholder := trans.web.modFilterByMod.txt()
                    )
                  )
                )
          ),
          table(cls := "slist slist-pad")(
            thead(
              tr(
                th(trans.web.modDate.txt()),
                th(trans.web.modUser.txt()),
                th(trans.web.modAction.txt()),
                th(trans.web.modDetails.txt())
              )
            ),
            tbody(
              logs.map: log =>
                tr(
                  td(momentFromNow(log.date)),
                  td(log.user.map { u => userIdLink(u.some, params = "?mod") }),
                  td(log.showAction.capitalize),
                  td(
                    shorten(~log.details, 100),
                    log.context.map { c =>
                      val shortText = c.text.map(t => frag(" " + shorten(t, 40)))
                      frag(
                        c.url
                          .map(u => a(href := u, targetBlank)(shortText | frag(" " + u).some))
                          .orElse(shortText),
                        c.id.map(id => frag(s" #$id "))
                      )
                    }
                  )
                )
            )
          )
        )
      )

  def permissions(u: User, permissions: List[(String, List[Permission])])(using ctx: Context, me: Me) =
    def findGranterPackage(perms: Set[Permission], perm: Permission): Option[Permission] =
      (!perms(perm)).so(perms.find(_.grants(perm)))
    Page(s"${u.username} permissions").css("mod.permission", "bits.form3"):
      main(cls := "mod-permissions page-small box box-pad")(
        boxTop(h1(userLink(u), " permissions")),
        standardFlash,
        postForm(cls := "form3", action := routes.Mod.permissions(u.username))(
          p(cls := "granted")(trans.web.modInGreenPermissionsEnabledManuallyOrBy.txt()),
          div(cls := "permission-list")(
            permissions
              .map: (categ, perms) =>
                st.section(
                  h2(categ),
                  perms.map: perm =>
                    val id = s"permission-${perm.dbKey}"
                    div(
                      cls := List("form-check__container" -> true, "granted" -> Granter.of(perm)(u)),
                      title := Granter
                        .of(perm)(u)
                        .so:
                          findGranterPackage(Permission(u), perm).map: p =>
                            s"Granted by package: $p"
                    )(
                      form3.nativeCheckbox(
                        id,
                        "permissions[]",
                        checked = u.roles.contains(perm.dbKey),
                        value = perm.dbKey,
                        disabled = !canGrant(perm)
                      ),
                      label(`for` := id, cls := "form-label")(perm.name)
                    )
                )
          ),
          form3.actions(
            a(href := routes.User.show(u.username))(trans.site.cancel()),
            Granter(_.ChangePermission).option:
              submitButton(cls := "button")(trans.site.save())
          )
        )
      )

  def presets(group: ModPresets.Group, form: Form[?])(using Context) =
    Page(s"$group presets").css("mod.misc", "bits.form3"):
      main(cls := "page-menu modMenu")(
        menu("presets"),
        div(cls := "page-menu__content box box-pad mod-presets")(
          boxTop(
            h1(
              s"$group presets",
              small(
                " / ",
                ModPresets.Group.values.filter(group !=).map { group =>
                  a(href := routes.Mod.presets(group.toString))(s"$group presets")
                }
              )
            )
          ),
          standardFlash,
          postForm(action := routes.Mod.presetsUpdate(group.toString))(
            form3.group(
              form("v"),
              raw(""),
              help = frag(
                trans.web.modFirstLineIsThePermissionsNeededTo.txt()
              ).some
            )(form3.textarea(_)(rows := 20)),
            form3.action(
              submitButton(cls := "button text", dataIcon := Icon.Checkmark)("Save")
            )
          )
        )
      )

  def emailConfirm(
      query: String,
      user: Option[UserWithPerfs],
      email: Option[EmailAddress],
      proposed: Option[EmailAddress] = None
  )(using Context) =
    Page(trans.web.modEmailConfirmation.txt())
      .css("mod.misc")
      .js(Esm("mod.emailConfirmation")):
        main(cls := "page-menu modMenu")(
          menu("email"),
          div(cls := "mod-confirm page-menu__content box box-pad")(
            h1(cls := "box__top")(trans.web.modConfirmAUserEmail.txt()),
            st.form(cls := "search", action := routes.Mod.emailConfirmGet, method := "GET")(
              input(name := "q", placeholder := "<email> <username (optional)>", value := query, autofocus)
            ),
            user.map: u =>
              div(cls := "slist-wrapper")(
                table(cls := "slist")(
                  thead:
                    tr(
                      th(trans.web.modUser.txt()),
                      th(trans.site.email.txt()),
                      th(trans.site.games.txt()),
                      th(trans.web.modMarks.txt()),
                      th(trans.web.modCreated.txt()),
                      th(trans.web.modActive.txt()),
                      th(trans.web.modConfirmed.txt())
                    )
                  ,
                  tbody:
                    tr(
                      td(userLink(u.user, withPerfRating = u.perfs.some, params = "?mod")),
                      td(email.fold("-")(_.value)),
                      td(u.count.game.localize),
                      td(
                        u.marks.engine.option("ENGINE"),
                        u.marks.boost.option("BOOSTER"),
                        u.marks.troll.option("SHADOWBAN"),
                        u.enabled.no.option("CLOSED")
                      ),
                      td(momentFromNow(u.createdAt)),
                      td(u.seenAt.map(momentFromNow(_))),
                      td(style := "font-size:2em")(
                        if proposed.isDefined then emptyFrag
                        else if !u.everLoggedIn then iconTag(Icon.Checkmark)(cls := "is-green")
                        else iconTag(Icon.X)(cls := "is-red")
                      )
                    )
                )
              ),
            for
              u <- user
              next <- proposed
            yield postForm(action := routes.Mod.emailConfirmApply)(
              input(tpe := "hidden", name := "q", value := query),
              input(tpe := "hidden", name := "user", value := u.id.value),
              submitButton(cls := "button")(
                trans.web.modConfirmAUserEmail(),
                " · ",
                u.username,
                " · ",
                next.value
              )
            )
          )
        )

  def reportMenu(using Context) = menu("report")

  def menu(active: String)(using ctx: Context): Frag = ctx.me.foldUse(emptyFrag): me ?=>
    bits.pageMenuSubnav(
      Granter(_.SeeReport)
        .option(a(cls := itemCls(active, "report"), href := routes.Report.list)(trans.web.modReports.txt())),
      Granter(_.ViewTrafficStats)
        .option(
          a(cls := itemCls(active, "traffic"), href := "/report/traffic")(
            lila.core.i18n.I18nKey("traffic:title")()
          )
        ),
      Granter(_.PublicChatView)
        .option(
          a(cls := itemCls(active, "public-chat"), href := routes.Mod.publicChat)(
            trans.web.modPublicChats.txt()
          )
        ),
      Granter(_.SeeReport).option:
        a(targetBlank, href := "https://monitor.lichess.ovh/d/ad7cldm/mod-queue-and-closed-report-charts"):
          "Queue charts"
      ,
      Granter(_.GamifyView)
        .option(
          a(cls := itemCls(active, "gamify"), href := routes.Mod.gamify)(trans.web.modHallOfFame.txt())
        ),
      Granter(_.GamifyView)
        .option(
          a(cls := itemCls(active, "log"), href := routes.Mod.log(me.username.some))(
            trans.web.modModLogs.txt()
          )
        ),
      Granter(_.UserSearch)
        .option(
          a(cls := itemCls(active, "search"), href := routes.Mod.search)(trans.web.modSearchUsers.txt())
        ),
      Granter(_.Admin)
        .option(a(cls := itemCls(active, "notes"), href := routes.Mod.notes())(trans.web.modModNotes.txt())),
      Granter(_.SetEmail)
        .option(
          a(cls := itemCls(active, "email"), href := routes.Mod.emailConfirmGet)(
            trans.web.modEmailConfirm.txt()
          )
        ),
      Granter(_.Pages)
        .option(a(cls := itemCls(active, "cms"), href := routes.Cms.index)(trans.web.modPages.txt())),
      Granter(_.ManageTournament)
        .option(
          a(cls := itemCls(active, "tour"), href := routes.TournamentCrud.index(1))(
            trans.web.modTournaments.txt()
          )
        ),
      Granter(_.ManageEvent)
        .option(
          a(cls := itemCls(active, "event"), href := routes.Event.manager())(trans.web.modEvents.txt())
        ),
      Granter(_.ModerateBlog)
        .option(
          a(cls := itemCls(active, "carousel"), href := routes.Ublog.modShowCarousel)(
            trans.web.modBlogCarousel.txt()
          )
        ),
      Granter(_.MarkEngine)
        .option(
          a(cls := itemCls(active, "irwin"), href := routes.Irwin.dashboard)(
            trans.web.modIrwinDashboard.txt()
          )
        ),
      Granter(_.MarkEngine)
        .option(
          a(cls := itemCls(active, "kaladin"), href := routes.Irwin.kaladin)(
            trans.web.modKaladinDashboard.txt()
          )
        ),
      Granter(_.Admin)
        .option(a(cls := itemCls(active, "mods"), href := routes.Mod.table)(trans.web.modMods.txt())),
      Granter(_.Presets)
        .option(
          a(cls := itemCls(active, "presets"), href := routes.Mod.presets("PM"))(
            trans.web.modMsgPresets.txt()
          )
        ),
      Granter(_.IpTiers)
        .option(
          a(cls := itemCls(active, "ip-tiers"), href := routes.Dev.ipTiers)(trans.web.modIPLimitTiers.txt())
        ),
      Granter(_.Settings)
        .option(
          a(cls := itemCls(active, "setting"), href := routes.Dev.settings)(trans.web.modSettings.txt())
        ),
      Granter(_.Cli).option(a(cls := itemCls(active, "cli"), href := routes.Dev.cli)("CLI"))
    )

  private def itemCls(active: String, item: String) = if active == item then "active" else ""

  def modUserSearchResult(r: ModUserSearchResult)(using Translate) =
    div(cls := "box__pad")(
      p(
        if r.regexMatch then frag(trans.web.modCorrectlyFormedUsername.txt())
        else frag(trans.web.modIncorrectlyFormedUsername.txt())
      ),
      p(
        if r.exists then frag(trans.web.modNotAvailableAlreadyExistsInTheUser.txt())
        else frag(trans.web.modAvailableDoesntExistInTheUserDatabase.txt())
      ),
      p(
        r.lameNameMatch
          .fold(frag(trans.web.modDoesntSeemTooLameOfAName.txt()))(lame => frag("❌ ", lame))
      )
    )
