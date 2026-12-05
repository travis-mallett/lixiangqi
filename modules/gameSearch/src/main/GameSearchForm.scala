package lila.gameSearch

import play.api.data.*
import play.api.data.Forms.*

import java.time.LocalDate

import lila.common.Form.*
import lila.core.i18n.Translate

final private[gameSearch] class GameSearchForm:

  def search(using Translate) = Form(
    mapping(
      "players" -> mapping(
        "a" -> optional(username.historicalField),
        "b" -> optional(username.historicalField),
        "winner" -> optional(username.historicalField),
        "loser" -> optional(username.historicalField),
        "white" -> optional(username.historicalField),
        "black" -> optional(username.historicalField)
      )(SearchPlayer.apply)(unapply),
      "winnerColor" -> optional(numberIn(FormHelpers.winnerColors)),
      "source" -> optional(numberIn(FormHelpers.sources)),
      "mode" -> optional(numberIn(FormHelpers.modes)),
      "turnsMin" -> optional(numberIn(FormHelpers.turns)),
      "turnsMax" -> optional(numberIn(FormHelpers.turns)),
      "hasAi" -> optional(numberIn(FormHelpers.hasAis)),
      "aiLevelMin" -> optional(numberIn(FormHelpers.aiLevels)),
      "aiLevelMax" -> optional(numberIn(FormHelpers.aiLevels)),
      "durationMin" -> optional(numberIn(FormHelpers.durations)),
      "durationMax" -> optional(numberIn(FormHelpers.durations)),
      "clockInit" -> optional(numberIn(FormHelpers.clockInits)),
      "clockInc" -> optional(numberIn(FormHelpers.clockIncs)),
      "dateMin" -> GameSearchForm.dateField,
      "dateMax" -> GameSearchForm.dateField,
      "status" -> optional(numberIn(FormHelpers.statuses)),
      "analysed" -> optional(tolerantBoolean),
      "sort" -> optional(
        mapping(
          "field" -> stringIn(Sorting.fields),
          "order" -> stringIn(Sorting.orders)
        )(SearchSort.apply)(unapply)
      )
    )(SearchData.apply)(unapply)
  ).fill(SearchData())

private[gameSearch] object GameSearchForm:
  val dateField = optional(ISODateOrTimestamp.mapping)

case class SearchData(
    players: SearchPlayer = SearchPlayer(),
    winnerColor: Option[Int] = None,
    source: Option[Int] = None,
    mode: Option[Int] = None,
    turnsMin: Option[Int] = None,
    turnsMax: Option[Int] = None,
    hasAi: Option[Int] = None,
    aiLevelMin: Option[Int] = None,
    aiLevelMax: Option[Int] = None,
    durationMin: Option[Int] = None,
    durationMax: Option[Int] = None,
    clockInit: Option[Int] = None,
    clockInc: Option[Int] = None,
    dateMin: Option[LocalDate] = None,
    dateMax: Option[LocalDate] = None,
    status: Option[Int] = None,
    analysed: Option[Boolean] = None,
    sort: Option[SearchSort] = None
):

  def sortOrDefault = sort | SearchSort()

  def nonEmptyQuery: Option[SearchData] = Option.when(NativeGameQuery.filters(this).nonEmpty)(this)

case class SearchPlayer(
    a: Option[UserStr] = None,
    b: Option[UserStr] = None,
    winner: Option[UserStr] = None,
    loser: Option[UserStr] = None,
    white: Option[UserStr] = None,
    black: Option[UserStr] = None
):

  lazy val cleanA = a.map(_.id)
  lazy val cleanB = b.map(_.id)
  def cleanWinner = oneOf(winner)
  def cleanLoser = oneOf(loser)
  def cleanWhite = oneOf(white)
  def cleanBlack = oneOf(black)

  private def oneOf(s: Option[UserStr]) = s.map(_.id).filter(List(cleanA, cleanB).flatten.contains)

case class SearchSort(
    field: String = Sorting.default.f,
    order: String = Sorting.default.order
)
