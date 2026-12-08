package lila.tutor
package ui

import lila.ui.*
import lila.ui.ScalatagsTemplate.{ *, given }

final class TutorQueueUi(helpers: Helpers, bits: TutorBits):
  import helpers.*

  def waitingText(a: TutorQueue.Awaiting)(using Translate) =
    frag(
      p(bits.reportTime(a.config)),
      p(strong(cls := "tutor__intro")(trans.web.tutorHeresThePlan.txt())),
      examinationMethod,
      p(eta(a))
    )

  def waitingGames(a: TutorQueue.Awaiting) =
    div(cls := "tutor__waiting__games", attrData("tutor-user") := a.config.user):
      div(cls := "tutor__waiting__games__carousel"):
        a.games.map: pov =>
          xiangqiGroundMini(
            pov.game.xiangqi.state.fen,
            pov.color,
            pov.game.xiangqi.moves.lastOption.map(_.value)
          )(
            div(cls := "tutor__waiting-game is2d")
          )

  def whatTutorIsAbout(using Translate) = frag(
    h2(trans.web.tutorWhatAreYourStrengthsAndWeaknesses.txt()),
    p(trans.web.tutorLixiangqiCanExamineYourGamesAndCompare.txt()),
    br,
    p(
      trans.web.tutorTutorIsAllAboutStatisticalAnalysisAnd.txt(),
      br,
      "No AI nonsense and no gimmicks; just concrete data about key metrics of your playstyle."
    )
  )

  def examinationMethod(using Translate) = ol(
    li("Analyse many of your games with ", lila.ui.bits.engineFullName),
    li(trans.web.tutorBuildDetailedInsightReportsForEachOf.txt()),
    li(trans.web.tutorCompareTheseInsightsToOtherPlayersWith.txt())
  )

  private def eta(a: TutorQueue.Awaiting)(using Translate) =
    frag(
      (a.q.position > 10).option:
        frag("There are ", (a.q.position - 1), " players in the queue before you.", br)
      ,
      "Your report should be ready in about ",
      showMinutes(a.q.eta.toMinutes.toInt.atLeast(1)),
      "."
    )
