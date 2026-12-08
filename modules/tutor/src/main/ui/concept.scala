package lila.tutor
package ui

import lila.core.i18n.{ I18nKey as trans, Translate }
import lila.insight.{ InsightMetric, Phase }
import lila.ui.ScalatagsTemplate.*
import lila.xiangqi.Xiangqi

sealed class TutorConcept(
    val name: String,
    val descShort: String,
    val descLong: Option[Frag],
    val unit: TutorUnit,
    val icon: TutorIcon
)

object concept:

  import TutorUnit.*

  val speed = TutorConcept(
    "Speed",
    "How fast you play, based on average remaining time on your clock.",
    frag(
      "Percentage of your available clock time during the middlegame and endgame phases. ",
      "Being consistently lower on time than your peers might indicate time pressure issues."
    ).some,
    percent,
    TutorIcon.sprint
  )
  val clockFlagVictory = TutorConcept(
    "Flagging skills",
    "How often you win by flagging the opponent.",
    frag(
      "Percentage of your victories that are won by flagging the opponent. ",
      "It might be higher if you favor time controls without an increment."
    ).some,
    percent,
    TutorIcon.flyingFlag
  )
  val clockTimeUsage = TutorConcept(
    "Clock time usage",
    "How well you make use of your available time.",
    frag(
      "Losing games with a lot of time left is poor usage of the clock. ",
      "This metric only looks at lost games, and the clock time you could have used to turn things around."
    ).some,
    percent,
    TutorIcon.clockwork
  )

  private val winPercentLink = a(href := "/page/accuracy#first-compute-win")
  private val accuracyLink = a(href := "/page/accuracy#then-compute-accuracy")

  val accuracy =
    TutorConcept(
      "Accuracy",
      InsightMetric.MeanAccuracy.description,
      frag(
        "Accuracy is computed from engine evaluation and the ",
        winPercentLink("Lichess winning chances formula"),
        ". It applies to all your moves, and reflects the global objective quality of your play."
      ).some,
      percent,
      TutorIcon.targeting
    )
  val tacticalAwareness =
    TutorConcept(
      "Tactical Awareness",
      InsightMetric.Awareness.description,
      frag(
        "The ",
        accuracyLink("accuracy"),
        " of your moves after your opponent blunders. It shows your ability to identify and take advantage of tactical opportunities."
      ).some,
      percent,
      TutorIcon.eyeTarget
    )
  val resourcefulness =
    TutorConcept(
      "Resourcefulness",
      "How often you come back from lost positions.",
      frag(
        "Percentage of games that you managed to save (win or draw) after being in a lost position (< 33% ",
        winPercentLink("winning chances"),
        "). ",
        "It reflects how resilient you are in difficult positions, and how well you can find resources to turn things around."
      ).some,
      percent,
      TutorIcon.riposte
    )
  def conversion(using Translate) =
    TutorConcept(
      "Conversion",
      "How often you convert good positions into victories.",
      frag(
        trans.web.tutorWhenYouGetAWinningPosition.txt(),
        winPercentLink("winning chances"),
        " > 67%), how often do you convert it into a win? It reflects your ability to capitalize on advantages and close out games."
      ).some,
      percent,
      TutorIcon.cycle
    )

  def performance(using Translate) =
    TutorConcept(
      "Performance",
      InsightMetric.Performance.description,
      frag(trans.web.tutorYourGlicko2RatingIfItWas.txt()).some,
      rating,
      TutorIcon.steelwingEmblem
    )

  val phaseIcon: Phase => TutorIcon =
    case Phase.Opening => TutorIcon.groundSprout
    case Phase.Middle => TutorIcon.magicTrick
    case Phase.End => TutorIcon.towerFall

  def phase(phase: Phase, unit: TutorUnit = percent) = adhoc(phase.name, phaseIcon(phase), unit)

  val pieceIcon: Xiangqi.Role => TutorIcon =
    case Xiangqi.Role.General => TutorIcon.general
    case Xiangqi.Role.Advisor => TutorIcon.advisor
    case Xiangqi.Role.Elephant => TutorIcon.elephant
    case Xiangqi.Role.Horse => TutorIcon.horse
    case Xiangqi.Role.Chariot => TutorIcon.chariot
    case Xiangqi.Role.Cannon => TutorIcon.cannon
    case Xiangqi.Role.Soldier => TutorIcon.soldier
    case Xiangqi.Role.Banner => TutorIcon.banner
    case _ => TutorIcon.targeting

  def piece(piece: Xiangqi.Role, unit: TutorUnit = percent) = adhoc(piece.name, pieceIcon(piece), unit)

  private def adhoc(name: String, icon: TutorIcon, unit: TutorUnit) =
    TutorConcept(name, "", none, unit, icon)

  def show(concept: TutorConcept): Tag =
    span(cls := "tutor__concept")(concept.name)

sealed trait TutorUnit:
  def html[V: TutorNumber](v: V): Frag
  def text[V: TutorNumber](v: V): String

object TutorUnit:

  val rating: TutorUnit = new:
    def html[V: TutorNumber](v: V) = strong(text(v))
    def text[V](v: V)(using number: TutorNumber[V]) = f"${number.double(v)}%1.0f"
  val percent: TutorUnit = new:
    def html[V: TutorNumber](v: V) = frag(strong(number(v)), "%")
    def text[V: TutorNumber](v: V) = s"${number(v)}%"
    private def number[V](v: V)(using n: TutorNumber[V]) = f"${n.double(v)}%1.1f"
