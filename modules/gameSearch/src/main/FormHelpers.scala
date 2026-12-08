package lila.gameSearch

import chess.Status
import lila.core.game.Source

object FormHelpers:

  import lila.common.Form.*
  import lila.core.i18n.{ Translate, I18nKey as trans }

  def durations(using Translate): List[(Int, String)] =
    ((30, trans.site.nbSeconds.pluralSameTxt(30)) ::
      options(
        List(60, 60 * 2, 60 * 3, 60 * 5, 60 * 10, 60 * 15, 60 * 20, 60 * 30),
        i => trans.site.nbMinutes.pluralSameTxt(i / 60)
      ).toList) :+
      (60 * 60 * 1 -> trans.site.nbHours.pluralSameTxt(1)) :+
      (60 * 60 * 2 -> trans.site.nbHours.pluralSameTxt(2)) :+
      (60 * 60 * 3 -> trans.site.nbHours.pluralSameTxt(3))

  def clockInits(using Translate) = List(
    (30, trans.site.nbSeconds.pluralSameTxt(30)),
    (45, trans.site.nbSeconds.pluralSameTxt(45))
  ) ::: options(
    List(
      60 * 1,
      60 * 2,
      60 * 3,
      60 * 5,
      60 * 10,
      60 * 15,
      60 * 20,
      60 * 30,
      60 * 45,
      60 * 60,
      60 * 90,
      60 * 120,
      60 * 150,
      60 * 180
    ),
    i => trans.site.nbMinutes.pluralSameTxt(i / 60)
  ).toList

  def clockIncs(using Translate) =
    options(
      List(0, 1, 2, 3, 5, 10, 15, 20, 30, 45, 60, 90, 120, 150, 180),
      i => trans.site.nbSeconds.pluralSameTxt(i)
    ).toList

  def winnerColors(using Translate) = List(1 -> trans.site.white.txt(), 2 -> trans.site.black.txt())

  def sources(using Translate) =
    Source.searchable.map: source =>
      val label = source match
        case Source.Lobby => trans.site.lobby
        case Source.Friend => trans.search.sourceFriend
        case Source.Ai => trans.search.sourceAi
        case Source.Position => trans.search.sourcePosition
        case Source.Arena => trans.search.sourceArena
        case Source.Simul => trans.search.sourceSimul
        case Source.Pool => trans.search.sourcePool
        case Source.Swiss => trans.search.sourceSwiss
        case _ => trans.search.source
      source.id -> label.txt()

  def modes(using Translate) = List(0 -> trans.site.casual.txt(), 1 -> trans.site.ranked.txt())

  val turns = options(
    (1 to 5) ++ (10 to 45 by 5) ++ (50 to 90 by 10) ++ (100 to 300 by 25),
    _.toString
  )

  def hasAis(using Translate) = List(0 -> trans.site.human.txt(), 1 -> trans.site.computer.txt())

  def aiLevels(using Translate) =
    lila.core.game.AiLevel.levels.map(level => level -> trans.search.computerLevel.txt(level))

  def statuses(using Translate) = Status.finishedNotCheated.flatMap:
    case Status.Timeout | Status.NoStart | Status.UnknownFinish => none
    case s =>
      val label = s match
        case Status.Outoftime => trans.search.resultClockFlag.txt()
        case Status.VariantEnd => trans.search.resultVariantEnd.txt()
        case Status.InsufficientMaterialClaim => trans.search.resultInsufficientMaterialClaim.txt()
        case Status.Mate => trans.search.resultMate.txt()
        case Status.Resign => trans.search.resultResign.txt()
        case Status.Stalemate => trans.site.stalemate.txt()
        case Status.Draw => trans.site.draw.txt()
        case _ => s.toString
      Some(s.id -> label)
