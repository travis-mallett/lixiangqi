package lila.web
package ui

import lila.core.i18n.{ I18nKey as trans, Translate }
import lila.ui.*

import ScalatagsTemplate.{ *, given }

object contact:

  import trans.contact.*
  import navTree.*
  import navTree.Node.*

  def contactEmailLink(email: String)(using Translate) =
    bits.contactEmailLinkEmpty(email)(trans.site.clickToRevealEmailAddress())

  def apply(contactEmail: EmailAddress)(using Translate): Frag =
    frag(
      h1(cls := "box__top")(contactLichess()),
      div(cls := "nav-tree")(renderNode(menu(contactEmail), none))
    )

  private def reopenLeaf(prefix: String)(using Translate) =
    Leaf(
      s"$prefix-reopen",
      wantReopen(),
      frag(
        p(a(href := routes.Account.reopen)(reopenOnThisPage())),
        p(doNotAskByEmailToReopen())
      )
    )

  private def howToReportBugs(using Translate): Frag =
    frag(
      ul(
        li(
          a(href := "https://github.com/travis-mallett/lixiangqi/issues")(reportWebsiteIssue())
        ),
        li(
          a(href := "https://discord.gg/rUFqhX7SzJ")(reportBugInDiscord())
        )
      ),
      p(howToReportBug())
    )

  def menu(contactEmail: EmailAddress)(using Translate): Branch =
    Branch(
      "root",
      whatCanWeHelpYouWith(),
      List(
        Branch(
          "login",
          iCantLogIn(),
          List(
            Leaf(
              "email-confirm",
              noConfirmationEmail(),
              p(
                a(href := routes.Account.emailConfirmHelp)(visitThisPage()),
                "."
              )
            ),
            Leaf(
              "forgot-password",
              forgotPassword(),
              p(
                a(href := routes.Auth.passwordReset)(visitThisPage()),
                "."
              )
            ),
            Leaf(
              "forgot-username",
              forgotUsername(),
              p(
                a(href := routes.Auth.login)(youCanLoginWithEmail()),
                "."
              )
            ),
            Leaf(
              "lost-2fa",
              lost2FA(),
              p(a(href := routes.Auth.passwordReset)(doPasswordReset()), ".")
            ),
            reopenLeaf("login")
          )
        ),
        Branch(
          "account",
          accountSupport(),
          List(
            Leaf(
              "title",
              wantTitle(),
              p(
                a(href := routes.TitleVerify.index)(visitTitleConfirmation()),
                "."
              )
            ),
            Leaf(
              "close",
              wantCloseAccount(),
              frag(
                p(a(href := routes.Account.close)(closeYourAccount()), "."),
                p(doNotAskByEmail())
              )
            ),
            reopenLeaf("account"),
            Leaf(
              "change-username",
              wantChangeUsername(),
              frag(
                p(a(href := routes.Account.username)(changeUsernameCase()), "."),
                p(cantChangeMore()),
                p(orCloseAccount())
              )
            ),
            Leaf(
              "clear-history",
              wantClearHistory(),
              frag(
                p(cantClearHistory()),
                p(orCloseAccount())
              )
            )
          )
        ),
        Leaf(
          "report",
          wantReport(),
          frag(
            p(
              a(href := routes.Report.form)(toReportAPlayerUseForm()),
              "."
            ),
            p(
              youCanAlsoReachReportPage(
                button(cls := "thin button button-empty", dataIcon := Icon.CautionTriangle)
              )
            ),
            p(
              doNotMessageModerators(),
              br,
              doNotReportInForum(),
              br,
              doNotSendReportEmails(),
              br,
              onlyReports()
            )
          )
        ),
        Branch(
          "bug",
          wantReportBug(),
          List(
            Leaf(
              "enpassant",
              illegalPawnCapture(),
              frag(
                p(trans.site.xiangqiPawnCaptureRules()),
                p(a(href := fideHandbookUrl)(trans.faq.fideHandbook()))
              )
            ),
            Leaf(
              "flying-general",
              illegalCastling(),
              frag(
                p(castlingPrevented()),
                p(a(href := "https://en.wikipedia.org/wiki/Xiangqi#Rules")(castlingRules()), "."),
                p(a(href := "/learn")(tryCastling()), "."),
                p(castlingImported())
              )
            ),
            Leaf(
              "insufficient",
              insufficientMaterial(),
              frag(
                p(a(href := fideHandbookUrl)(fideMate()), "."),
                p(knightMate())
              )
            ),
            Leaf(
              "casual",
              "Why didn't my Xiangqi rank change?",
              frag(
                p(trans.web.contactOnlyCompletedGamesFromTheRanked15.txt()),
                p(trans.web.contactChallengesCustomGamesRematchesAIGamesAPI.txt())
              )
            ),
            Leaf(
              "error-page",
              errorPage(),
              frag(
                p(reportErrorPage()),
                howToReportBugs
              )
            ),
            Leaf(
              "security",
              "Security vulnerability",
              p(
                "Please refer to our ",
                a(href := "https://github.com/travis-mallett/lixiangqi/security/policy")(
                  trans.web.contactSecurityPolicy.txt()
                ),
                "."
              )
            ),
            Leaf(
              "other-bug",
              "Other bug",
              frag(
                p(trans.web.contactIfYouFoundANewBugYou.txt()),
                howToReportBugs
              )
            )
          )
        ),
        frag(
          p(doNotMessageModerators()),
          p(sendAppealTo(a(href := routes.Appeal.home)(routes.Appeal.home.url))),
          p(
            falsePositives(),
            br,
            ifLegit()
          )
        ).pipe { appealBase =>
          Branch(
            "appeal",
            banAppeal(),
            List(
              Leaf(
                "appeal-cheat",
                engineAppeal(),
                frag(
                  appealBase,
                  p(
                    accountLost(),
                    br,
                    doNotDeny()
                  )
                )
              ),
              Leaf(
                "appeal-other",
                otherRestriction(),
                appealBase
              )
            )
          )
        },
        Branch(
          "collab",
          collaboration(),
          List(
            Leaf(
              "gdpr",
              "GDPR erasure",
              p(
                "You may request the ",
                a(href := routes.Account.delete)(
                  trans.web.contactCompleteDeletionOfYourLixiangqiAccount.txt()
                )
              )
            ),
            Leaf(
              "dmca",
              "DMCA / Intellectual Property Take Down Notice",
              p(
                a(href := "/dmca")(trans.web.contactCompleteThisForm.txt()),
                " ",
                "if you are the original copyright holder, or an agent acting on behalf of the copyright holder, and believe Lixiangqi is hosting work(s) you hold the copyright to."
              )
            ),
            Leaf(
              "contact-broadcast",
              "Broadcast a tournament on Lixiangqi",
              frag(
                p(
                  "If you want to officially broadcast a tournament on Lixiangqi, ",
                  "or have any questions about our broadcasts:"
                ),
                p(
                  "Please contact our Broadcast Team at ",
                  contactEmailLink("broadcast@lixiangqi.com"),
                  " or on ",
                  a(href := "https://discord.gg/rUFqhX7SzJ")(trans.web.contactOurDiscord.txt()),
                  "."
                )
              )
            ),
            Leaf(
              "authorize",
              authorizationToUse(),
              frag(
                p(welcomeToUse()),
                p(videosAndBooks()),
                p(creditAppreciated())
              )
            ),
            Leaf(
              "monetize",
              monetizing(),
              frag(
                p(trans.web.contactWeAreNotInterestedInAnyWay.txt()),
                p(
                  monetiseNoAdsTrackingOrTraffic()
                ),
                p(monetiseNoMarketingEmail()),
                br,
                p(
                  monetiseEncourageEveryoneTo(a(href := "/ads")(monetiseBlockAllAdsAndTrackers()))
                )
              )
            ),
            Leaf(
              "buy",
              buyingLichess(),
              p(trans.web.contactWeAreNotSellingToAnyoneFor.txt())
            ),
            Leaf(
              "contact-other",
              noneOfTheAbove(),
              frag(
                p(sendEmailAt(contactEmailLink(contactEmail.value))),
                p(explainYourRequest())
              )
            )
          )
        )
      )
    )
