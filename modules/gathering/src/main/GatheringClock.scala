package lila.gathering

import lila.common.Form.*
import lila.core.i18n.{ I18nKey as trans, Translate }

object GatheringClock:

  val times: Seq[Double] = Seq(0d, 1 / 4d, 1 / 2d, 3 / 4d, 1d, 3 / 2d) ++ {
    (2 to 8 by 1) ++ (10 to 45 by 5) ++ (50 to 60 by 10)
  }.map(_.toDouble)
  val timeDefault = 2d

  def timeChoices(using Translate) = optionsDouble(times, minutes => limitLabel((minutes * 60).toInt))

  def limitLabel(seconds: Int)(using Translate): String =
    if seconds % 60 == 0 then trans.site.nbMinutes.pluralSameTxt(seconds / 60)
    else trans.site.nbSeconds.pluralSameTxt(seconds)

  val incrementValues =
    (0 to 2 by 1) ++ (3 to 7) ++ (10 to 30 by 5) ++ (40 to 60 by 10)
  val incrementDefault = chess.Clock.IncrementSeconds(0)
  def incrementChoices(using Translate) = options(incrementValues, trans.site.nbSeconds.pluralSameTxt(_))
