package lila.tournament
package ui

import play.api.libs.json.*

import lila.common.Json.given
import lila.common.String.html.markdownLinksOrRichText
import lila.core.config.NetDomain
import lila.gathering.ui.GatheringUi
import lila.gathering.Condition.WithVerdicts
import lila.ui.*

import ScalatagsTemplate.{ *, given }

final class TournamentShow(helpers: Helpers, gathering: GatheringUi)(using NetDomain):
  import helpers.{ *, given }

  def apply(
      tour: Tournament,
      verdicts: lila.gathering.Condition.WithVerdicts,
      shieldOwner: Option[UserId],
      data: JsObject,
      chat: Option[(Frag, JsObject)],
      streamers: Frag
  )(using ctx: Context) =
    val extraCls = tour.scheduleData.so: (freq, speed) =>
      s" tour-sched tour-sched-${freq.name} tour-speed-${speed.name} tour-variant-${tour.variant.key} tour-id-${tour.id}"
    basePage(tour)
      .js:
        PageModule(
          "tournament",
          Json.obj(
            "data" -> data,
            "userId" -> ctx.userId,
            "chat" -> chat._2F
          )
        )
      .csp(_.withLilaHttp):
        main(cls := s"tour variant-${tour.variant.key}$extraCls")(
          st.aside(cls := "tour__side"):
            side(tour, verdicts, shieldOwner, chat._1F, streamers)
          ,
          div(cls := "tour__main")(div(cls := "box")),
          tour.isCreated.option(div(cls := "tour__faq"):
            if tour.gameVariant == lila.xiangqi.GameVariant.ThreeKingdoms then kingdomsFaq
            else faq(tour.isPrivate.option(tour.id)))
        )

  def restricted(tour: Tournament)(using ctx: Context) =
    basePage(tour):
      main(cls := s"tour variant-${tour.variant.key}")(
        st.aside(cls := "tour__side"):
          side(tour, WithVerdicts(Nil), none, none, emptyFrag)
        ,
        div(cls := "tour__main")(
          div(cls := "tour__main"):
            div(cls := "box")(
              div(cls := "tour__main__header")(h1(tour.name())),
              tour.winnerId.map: winnerId =>
                p(cls := "box__pad")(
                  trans.arena.tournamentWinners(),
                  ":  ",
                  userIdLink(winnerId.some)
                )
            )
        ),
        tour.isCreated.option(div(cls := "tour__faq"):
          if tour.gameVariant == lila.xiangqi.GameVariant.ThreeKingdoms then kingdomsFaq
          else faq(tour.isPrivate.option(tour.id)))
      )

  private def basePage(tour: Tournament)(using ctx: Context) =
    Page(s"${tour.name()} #${tour.id}")
      // Empty scheduled events are deleted at finish when no games were played.
      .flag(_.noRobots, tour.isPrivate || (tour.isScheduled && !tour.isFinished && tour.nbPlayers == 0))
      .i18n(_.arena)
      .i18nOpt(tour.gameVariant == lila.xiangqi.GameVariant.ThreeKingdoms, _.threeKingdoms)
      .i18nOpt(tour.isTeamBattle, _.team)
      .css:
        if tour.isTeamBattle then "tournament.show.team-battle"
        else "tournament.show"
      .graph(
        title = s"${tour.name()}: ${tour.gameVariant.name} ${tour.clock.show} Casual #${tour.id}",
        url = routeUrl(routes.Tournament.show(tour.id)),
        description =
          s"${tour.nbPlayers} players compete in the ${showEnglishDate(tour.startsAt)} ${tour.name()}. " +
            s"${tour.clock.show} casual games are played during ${tour.minutes} minutes. " +
            tour.winnerId.fold("Winner is not yet decided."): winnerId =>
              s"${titleNameOrId(winnerId)} takes the prize home!"
      )

  private def kingdomsFaq(using Context) = frag(
    h2(trans.site.threeKingdoms()),
    p(trans.threeKingdoms.tournamentRules()),
    p(trans.threeKingdoms.tournamentClock()),
    a(href := "/variant/threeKingdoms")(trans.threeKingdoms.rules())
  )

  object side:

    private val separator = " • "

    def apply(
        tour: Tournament,
        verdicts: lila.gathering.Condition.WithVerdicts,
        shieldOwner: Option[UserId],
        chat: Option[Frag],
        streamers: Frag
    )(using ctx: Context) =
      frag(
        div(cls := "tour__meta")(
          st.section(cls := "tour__meta__head", dataIcon := Icon.Trophy.toString)(
            div(
              p(
                tour.clock.show,
                separator,
                lila.core.i18n.I18nKey(tour.gameVariant.nameKey).txt(),
                tour.gameVariant.selectableRulesets
                  .contains(tour.ruleset)
                  .option(
                    frag(
                      separator,
                      if tour.ruleset == lila.xiangqi.adjudication.Ruleset.Unrestricted then
                        trans.site.xiangqiRulesUnrestricted()
                      else trans.site.xiangqiRulesTiantian()
                    )
                  ),
                tour.position.isDefined.so(s"$separator${trans.site.customPosition.txt()}"),
                separator,
                tour.durationString
              ),
              trans.site.casual(),
              separator,
              trans.arena.arena(),
              (Granter.opt(_.ManageTournament) || ctx.is(tour.createdBy)).option(
                frag(
                  " ",
                  a(href := routes.Tournament.edit(tour.id), title := trans.arena.editTournament.txt())(
                    iconTag(Icon.Gear)
                  )
                )
              ),
              Granter
                .opt(_.GamesModView)
                .option(
                  frag(
                    " ",
                    a(
                      href := routes.Tournament.moderation(tour.id, "recentlyCreated"),
                      title := trans.web.tournamentModeration.txt()
                    )(iconTag(Icon.Agent))
                  )
                )
            )
          ),
          tour.teamBattle.map(teamBattle(tour)),
          div(cls := "scrollable-content")(
            shieldOwner.map: owner =>
              st.section(cls := "description")(
                p(cls := "defender", dataIcon := Icon.Shield)(
                  trans.arena.defender(),
                  userIdLink(owner.some)
                )
              ),
            tour.description.map: d =>
              st.section(cls := "description")(markdownLinksOrRichText(d)),
            tour.payouts.map(gathering.payouts),
            List(
              (!tour.berserkable).option(
                div(cls := "text", dataIcon := Icon.Berserk)(trans.arena.noBerserkAllowed())
              ),
              (!tour.streakable).option(
                div(cls := "text", dataIcon := Icon.Fire)(trans.arena.noArenaStreaks())
              ),
              tour.isScheduled.not.option(frag(small(trans.site.by(userIdLink(tour.createdBy.some))), br)),
              (!tour.isStarted || (tour.isScheduled && tour.position.isDefined))
                .option(absClientInstant(tour.startsAt))
            ).flatten.nonEmptyOption.map(st.section(_)),
            tour.position.map { fen =>
              st.section(
                trans.site.customPosition(),
                separator,
                lila.ui.bits.fenAnalysisLink(fen.into(chess.format.Fen.Full))
              )
            }
          ),
          gathering.verdicts(verdicts, tour.perfType, tour.isEnterable),
          tour.hasUnofficialPrize.option(gathering.userPrizeDisclaimer(tour.createdBy)),
          List(shieldOwner, tour.description, tour.payouts)
            .exists(_.isDefined)
            .option(button(cls := "disclosure"))
        ),
        streamers,
        sideBotsWarning(tour),
        chat
      )

    private def sideBotsWarning(tour: Tournament)(using Translate) =
      tour.conditions.allowsBots.option:
        div(cls := "tour__bots-warning")(
          img(src := staticAssetUrl("images/icons/bot.webp")),
          div(
            h2(trans.web.tournamentBotTournament.txt()),
            p(
              "The organizer has decided to let ",
              userTitleTag(lila.core.AccountTitle.BOT),
              " accounts play in this tournament."
            ),
            p(
              "You will have to face ",
              strong(trans.web.tournamentChessEngines.txt()),
              " in some of your games."
            )
          )
        )

    private def teamBattle(tour: Tournament)(battle: TeamBattle)(using ctx: Context) =
      st.section(cls := "team-battle", dataIcon := Icon.Group):
        div(
          p(
            trans.team.battleOfNbTeams.pluralSame(battle.teams.size),
            " ",
            a(href := routes.Cms.lonePage(lila.core.id.CmsPageKey("team-battle-faq"))):
              iconTag(Icon.InfoCircle)
          ),
          trans.team.nbLeadersPerTeam.pluralSame(battle.nbLeaders),
          (ctx.is(tour.createdBy) || Granter.opt(_.ManageTournament)).option(
            frag(
              " ",
              a(href := routes.Tournament.teamBattleEdit(tour.id), title := trans.arena.editTeamBattle.txt()):
                iconTag(Icon.Gear)
            )
          )
        )
  end side

  object faq:

    import trans.arena as tra

    def page(using Context) =
      Page(trans.site.tournamentFAQ.txt()).css("bits.page")(pageContent)

    def pageContent(using Context) =
      main(cls := "page-small box box-pad page")(
        boxTop(
          h1(
            a(href := routes.Tournament.home, dataIcon := Icon.LessThan, cls := "text"),
            trans.site.tournamentFAQ()
          )
        ),
        div(cls := "body")(apply())
      )

    def apply(privateId: Option[TourId] = None)(using Context) =
      frag(
        privateId.map: id =>
          frag(
            h2(trans.arena.thisIsPrivate()),
            p(trans.arena.shareUrl(routeUrl(routes.Tournament.show(id))))
          ),
        p(trans.arena.willBeNotified()),
        h2(trans.web.tournamentDoTournamentGamesAffectMyXiangqiRank.txt()),
        p(trans.web.tournamentNoTournamentGamesAreCasualAndDo.txt()),
        h2(tra.howAreScoresCalculated()),
        p(tra.howAreScoresCalculatedAnswer()),
        h2(tra.berserk()),
        p(tra.berserkAnswer()),
        h2(tra.howIsTheWinnerDecided()),
        p(tra.howIsTheWinnerDecidedAnswer()),
        h2(tra.howDoesPairingWork()),
        p(tra.howDoesPairingWorkAnswer()),
        h2(tra.howDoesItEnd()),
        p(tra.howDoesItEndAnswer()),
        h2(tra.otherRules()),
        p(tra.thereIsACountdown()),
        p(tra.drawingWithinNbMoves.pluralSame(10)),
        p(tra.drawStreakStandard(30))
      )
  end faq
