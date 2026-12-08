package lila.appeal
package ui

import lila.core.id.CmsPageKey
import lila.ui.*
import lila.ui.ScalatagsTemplate.{ *, given }

final class AppealTreeUi(helpers: Helpers, ui: AppealUi)(
    newAppeal: AppealTopic => String => Context ?=> Frag,
    inactiveAppeals: List[Appeal] => (Context, Me) ?=> Frag
):
  import helpers.{ *, given }

  import trans.appeal as tap
  import lila.ui.navTree.*
  import lila.ui.navTree.Node.*

  private def cmsPageUrl(key: String) = routes.Cms.lonePage(CmsPageKey(key))

  private def noTopicMenu(status: UserStatus, appeals: UserAppeals)(using Context): Branch =
    Branch(
      "root",
      if status.isClean then tap.cleanAllGood() else "No active appeals",
      List(
        Leaf(
          "clean-other-account",
          "I want to appeal for another account",
          frag(
            p(
              trans.web.appealSorryWeDontTakeAppealsFromOther.txt()
            )
          )
        ).some,
        Option.when(status.modMessage && appeals.get(AppealTopic.warning).forall(_.isOpen)):
          Leaf(
            "clean-warning",
            "I want to discuss a warning I received",
            frag(
              p(
                trans.web.appealPleaseNoteThatWarningsAreOnlyWarnings.txt(),
                br,
                "If you still want to file an appeal, use the following form:"
              ),
              newAppeal(AppealTopic.warning)("")
            )
          )
        ,
        Option.when(status.chatTimeout && appeals.get(AppealTopic.chat).forall(_.isOpen)):
          Leaf(
            "clean-chat-timeout",
            "I want to discuss a chat timeout I received",
            frag(
              p(
                trans.web.appealPleaseNoteThatChatTimeoutsAreOnly.txt(),
                br,
                "If you still want to file an appeal, use the following form:"
              ),
              newAppeal(AppealTopic.chat)("")
            )
          )
        ,
        Leaf(
          "clean-other-issue",
          "I have another issue to discuss",
          p(
            trans.web.appealThisChannelOfCommunicationIsForAppealing.txt(),
            br,
            trans.web.appealOtherContactOptions(
              a(href := routes.Main.contact)(trans.web.appealTheContactPage.txt()),
              a(href := "https://discord.gg/rUFqhX7SzJ")(trans.web.appealOurDiscordServer.txt())
            ),
            br,
            trans.web.appealFurtherInformation(
              a(href := cmsPageUrl("appeal"))(trans.web.appealFindHereMoreInformationAboutAppeals.txt())
            )
          )
        ).some
      ).flatten
    )

  private def newAppealFieldset(form: Frag) =
    form3.fieldset("I have read the above, and want to create an appeal", toggle = false.some)(
      cls := "form-toggle"
    )(form)

  private def engineMenu(using Context): Branch =
    val accept =
      "I accept that I used external assistance in my games."
    val deny =
      "I deny having used external assistance in my games."
    Branch(
      "root",
      tap.engineMarked(),
      List(
        Leaf(
          "engine-accept",
          accept,
          frag(
            sendUsAnAppeal,
            newAppeal(AppealTopic.cheat)(s"$accept I am sorry and I would like another chance.")
          )
        ),
        Leaf(
          "engine-deny",
          deny,
          frag(
            p(trans.web.appealYouMaySendUsAnAppealAnd.txt()),
            p(strong(trans.web.appealWhatShouldIWriteInMyAppeal.txt())),
            p(trans.web.appealBeHonestAndTellUsTheTruth.txt()),
            p(
              trans.web.appealIncludeEverythingThatYouThinkMattersFor.txt()
            ),
            p(
              trans.web.appealItIsImportantToBeHonestFrom.txt()
            ),
            p(
              trans.web.appealNoteThatIfYourAppealIsDenied.txt()
            ),
            newAppealFieldset(newAppeal(AppealTopic.cheat)(deny))
          )
        )
      ),
      content = tap.engineMarkedInfo(a(href := cmsPageUrl("fair-play"))(tap.fairPlay())).some
    )

  private def boostMenu(using Context): Branch =
    val accept = "I accept that I manipulated my rating."
    val acceptFull =
      "I accept that I deliberately manipulated my rating by losing games on purpose, or by playing another account that was deliberately losing games. I am sorry and I would like another chance."
    val deny =
      "I deny having manipulated my rating."
    val denyFull =
      "I deny having manipulated my rank. I have never lost ranked games on purpose, or played several games with someone who does."
    Branch(
      "root",
      tap.boosterMarked(),
      List(
        Leaf(
          "boost-accept",
          accept,
          frag(
            sendUsAnAppeal,
            newAppeal(AppealTopic.boost)(acceptFull)
          )
        ),
        Leaf(
          "boost-deny",
          deny,
          frag(
            sendUsAnAppeal,
            newAppeal(AppealTopic.boost)(denyFull)
          )
        )
      ),
      content = tap.boosterMarkedInfo().some
    )

  private def muteMenu(using Context): Branch =
    val accept = "I accept that I have not followed the communication guidelines"
    val acceptFull =
      "I accept that I have not followed the communication guidelines. I will behave better in future, please give me another chance."
    val deny =
      "I have followed the communication guidelines"
    Branch(
      "root",
      tap.accountMuted(),
      List(
        Leaf(
          "mute-accept",
          accept,
          frag(
            p(
              "I accept that I have not followed the ",
              a(href := cmsPageUrl("communication-guidelines"))(
                trans.web.appealCommunicationGuidelines.txt()
              ),
              ". I will behave better in future, please give me another chance."
            ),
            sendUsAnAppeal,
            newAppeal(AppealTopic.comm)(acceptFull)
          )
        ),
        Leaf(
          "mute-deny",
          deny,
          frag(
            sendUsAnAppeal,
            newAppeal(AppealTopic.comm)(deny)
          )
        )
      ),
      content = tap
        .accountMutedInfo(
          a(href := cmsPageUrl("communication-guidelines"))(tap.communicationGuidelines())
        )
        .some
    )

  private def rankBanMenu(using Context): Branch =
    val accept = "I accept that I have manipulated my account to get on the leaderboard."
    val deny =
      "I deny having manipulated my account to get on the leaderboard."
    Branch(
      "root",
      tap.excludedFromLeaderboards(),
      List(
        Leaf(
          "rankban-accept",
          accept,
          frag(
            sendUsAnAppeal,
            newAppeal(AppealTopic.rank)(accept)
          )
        ),
        Leaf(
          "rankban-deny",
          deny,
          frag(
            sendUsAnAppeal,
            newAppeal(AppealTopic.rank)(deny)
          )
        )
      ),
      content = tap.excludedFromLeaderboardsInfo().some
    )

  private def arenaBanMenu(using Context): Branch =
    val noPlay = "I have joined many arenas without playing in them"
    val noStart = "I did not move in many arenas games"
    val deny = "I have followed fair-play and arenas rules"
    Branch(
      "root",
      tap.arenaBanned(),
      List(
        Leaf(
          "arena-ban-no-play",
          noPlay,
          frag(
            sendUsAnAppeal,
            newAppeal(AppealTopic.arena)(noPlay)
          )
        ),
        Leaf(
          "arena-ban-not-starting",
          noStart,
          frag(
            sendUsAnAppeal,
            newAppeal(AppealTopic.arena)(noStart)
          )
        ),
        Leaf(
          "arena-ban-deny",
          deny,
          frag(
            sendUsAnAppeal,
            newAppeal(AppealTopic.arena)(deny)
          )
        )
      )
    )

  private def hiddenBlogMenu(using Context): Branch =
    val accept =
      "I accept that I have broken the blog rules"
    val deny =
      "I deny having broken the blog rules."
    Branch(
      "root",
      tap.hiddenBlog(),
      List(
        Leaf(
          "hidden-blog-accept",
          accept,
          frag(
            sendUsAnAppeal,
            newAppeal(AppealTopic.blog)(accept)
          )
        ),
        Leaf(
          "hidden-blog-deny",
          deny,
          frag(
            sendUsAnAppeal,
            newAppeal(AppealTopic.blog)(deny)
          )
        )
      ),
      content = tap.hiddenBlogInfo(a(href := cmsPageUrl("blog-etiquette"))(tap.blogRules())).some
    )

  private def prizebanMenu(using Context): Branch =
    val prizebanExpired = "My ban duration has expired, as I was informed by moderators."
    val deny = "I reject any allegation of wrongdoing that may have prompted a prizeban."
    Branch(
      "root",
      tap.prizeBanned(),
      List(
        Leaf(
          "prizeban-expired",
          prizebanExpired,
          frag(
            sendUsAnAppeal,
            newAppeal(AppealTopic.prize)(prizebanExpired)
          )
        ),
        Leaf(
          "prizeban-deny",
          deny,
          frag(
            sendUsAnAppeal,
            newAppeal(AppealTopic.prize)(deny)
          )
        )
      )
    )

  private def playbanMenu(using Context): Branch =
    Branch(
      "root",
      tap.playTimeout(),
      List(
        Leaf(
          "playban-abort",
          "For having aborted too many games.",
          frag(
            p(
              trans.web.appealWeUnderstandYourFrustrationButTemporaryPlay.txt()
            ),
            p(trans.web.appealAFewThingsWeCanSuggestAre.txt()),
            ul(
              li(trans.web.appealDontSendAChallengeIfYouDont.txt()),
              li(
                trans.web.appealTheRankedRoomOnlyPairsPlayersAt.txt()
              ),
              li(
                trans.web.appealDontAbortGamesIfYouWantTo.txt()
              )
            )
          )
        ),
        Leaf(
          "playban-timeout",
          "For letting my game clock time run out.",
          p(
            trans.web.appealWeUnderstandYourFrustrationButTemporaryPlay2.txt()
          )
        ),
        Leaf(
          "playban-disconnect",
          "For frequently disconnecting from games.",
          frag(
            p(
              trans.web.appealWeUnderstandYourFrustrationButTemporaryPlay3.txt()
            ),
            p(
              trans.web.appealTheOnlyThingWeCanSuggestTo.txt()
            )
          )
        )
      )
    )

  private def altScreen(using Context) = div(cls := "leaf")(
    h2(tap.closedByModerators()),
    div(cls := "content")(
      p(trans.web.appealDidYouCreateMultipleAccountsIfSo.txt()),
      p(
        "If you violated the terms of service on a previous account, then you are not allowed to make a new one, ",
        "unless it was explicitly allowed by the moderation team during an appeal."
      ),
      p(
        trans.web.appealIfYouNeverViolatedTheTermsOf.txt()
      )
    ),
    newAppeal(AppealTopic.close)("")
  )

  def page(topic: Option[AppealTopic], status: UserStatus, appeals: UserAppeals)(using Context, Me) =
    ui.page(trans.web.appealAppealAModerationDecision.txt()):
      main(cls := "page page-small appeal force-ltr")(
        div(cls := "box box-pad")(
          h1(cls := "box__top")(trans.web.appealAppeal.txt()),
          div(
            cls := List(
              "nav-tree" -> true,
              "appeal-marked" -> topic.exists(AppealTopicApi.relevant.contains),
              "appeal-clean" -> status.isClean
            )
          )(
            topic.match
              case Some(AppealTopic.close) => altScreen
              case t =>
                val menu = t.flatMap(topicMenu.get) | (_ ?=> noTopicMenu(status, appeals))
                renderNode(menu, none, forceLtr = true)
          ),
          div(cls := "appeal__rules")(
            p(cls := "text warning-closure", dataIcon := Icon.CautionTriangle)(
              trans.site.closingAccountWithdrawAppeal()
            ),
            p(cls := "text", dataIcon := Icon.InfoCircle)(trans.contact.doNotMessageModerators()),
            p(
              a(cls := "text", dataIcon := Icon.InfoCircle, href := cmsPageUrl("appeal"))(
                trans.web.appealReadMoreAboutTheAppealProcess.txt()
              )
            ),
            p(
              a(cls := "text", dataIcon := Icon.Download, href := routes.Account.data)(
                trans.web.appealExportPersonalData.txt()
              )
            )
          )
        ),
        inactiveAppeals(appeals.value.values.toList)
      )

  private val topicMenu: Map[AppealTopic, Context ?=> Branch] = Map(
    AppealTopic.cheat -> engineMenu,
    AppealTopic.boost -> boostMenu,
    AppealTopic.comm -> muteMenu,
    AppealTopic.play -> playbanMenu,
    AppealTopic.rank -> rankBanMenu,
    AppealTopic.arena -> arenaBanMenu,
    AppealTopic.prize -> prizebanMenu,
    AppealTopic.blog -> hiddenBlogMenu
  )

  private def sendUsAnAppeal(using Translate) = frag(
    p(trans.web.appealSendUsAnAppealAndAModerator.txt()),
    p(trans.web.appealAddAnyRelevantInformationThatCouldHelp.txt()),
    p(trans.web.appealPleaseBeHonestConciseAndOnPoint.txt())
  )
