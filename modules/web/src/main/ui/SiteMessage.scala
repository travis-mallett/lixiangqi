package lila.web
package ui

import lila.ui.*

import ScalatagsTemplate.{ *, given }

final class SiteMessage(helpers: Helpers):
  import helpers.{ *, given }

  def apply(title: String, back: Option[String] = None, icon: Option[Icon] = None) =
    Page(title).wrap: body =>
      main(cls := "box box-pad")(
        boxTop(
          h1(dataIcon := icon.ifTrue(back.isEmpty), cls := List("text" -> (icon.isDefined && back.isEmpty)))(
            back.map: url =>
              a(href := url, dataIcon := Icon.LessThan, cls := "text"),
            title
          )
        ),
        body
      )

  def noBot(using Translate) = apply(trans.web.siteMessageNoBot.txt()):
    p(trans.web.siteMessageSorryBotAccountsAreNotAllowedHere.txt())

  def noEngine(using Translate) = apply(trans.web.siteMessageNoEngine.txt()):
    p(trans.web.siteMessageSorryEngineAssistedPlayersAreNotAllowed.txt())

  def noBooster(using Translate) = apply(trans.web.siteMessageNoBooster.txt()):
    p(trans.web.siteMessageSorryBoostersAndSandbaggersAreNotAllowed.txt())

  def noLame(using me: Me, translate: Translate) =
    if me.marks.boost then noBooster
    else if me.marks.engine then noEngine
    else // ?
      apply(trans.web.siteMessageRestricted.txt()):
        p(trans.web.siteMessageSorryTheAccessToThisResourceIs.txt())

  def blacklistedMessage(using ctx: Context) =
    s"Sorry, your IP address ${ctx.ip} has been used to violate the ToS, and is now blacklisted."

  def blacklistedSnippet(using Context) = lila.ui.Snippet(frag(blacklistedMessage))

  def streamingMod(using Translate) = apply(trans.web.siteMessageDisabledWhileStreaming.txt()):
    p(
      trans.web.siteMessageStreamingPrivacy.txt()
    )

  def challengeDenied(msg: String)(using Context) =
    apply(
      title = trans.challenge.challengeToPlay.txt(),
      back = routes.Lobby.home.url.some
    )(p(msg))

  def insightNoGames(u: User)(using Context) =
    apply(
      title = trans.web.siteMessageNoRankedGamesTitle.txt(u.username),
      back = routes.User.show(u.id).url.some
    ):
      p(
        trans.web.siteMessageNoRankedGamesDescription(userLink(u))
      )

  def teamCreateLimit(using Translate) = apply(trans.web.siteMessageCannotCreateTeam.txt()):
    p(trans.web.siteMessageYouHaveAlreadyCreatedATeamThis.txt())

  def teamJoinLimit(using Translate) = apply(trans.web.siteMessageCannotJoinTeam.txt()):
    p(trans.web.siteMessageYouHaveAlreadyJoinedTooManyTeams.txt())

  def relayPrivate(using Translate) =
    apply(trans.web.siteMessagePrivateTournament.txt(), routes.RelayTour.index().url.some):
      p(trans.web.siteMessageSorryThisTournamentIsPrivateOrMaybe.txt())

  def authFailed(using Translate) = apply(trans.web.siteMessageAccessDenied.txt()):
    p(trans.web.siteMessageYouTriedToVisitAPageYoure.txt())

  def serverError(msg: String)(using Translate) = apply(trans.web.siteMessageServerError.txt())(p(msg))

  def temporarilyDisabled(using Translate) = apply(trans.web.siteMessageTemporarilyDisabled.txt()):
    p(trans.web.siteMessageSorryThisFeatureIsTemporarilyDisabledWhile.txt())

  def rateLimited(using Translate): Page = rateLimited(trans.web.siteMessageTooManyRequests.txt())

  def rateLimited(msg: String)(using Translate) = apply(msg):
    p(trans.web.siteMessageYourDeviceOrNetworkHasSentToo.txt())

  def notYet(text: String)(using Translate) = apply(trans.web.siteMessageNotYetAvailable.txt())(p(text))
