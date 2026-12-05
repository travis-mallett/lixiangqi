package lila.gameSearch

import java.time.ZoneOffset
import lila.db.dsl.{ *, given }
import lila.game.{ BinaryFormat, Query }
import lila.game.Game.BSONFields as F

private[gameSearch] object NativeGameQuery:
  def selector(data: SearchData): Bdoc =
    $and((Query.finished :: filters(data))*)

  def sort(data: SearchData): Bdoc =
    val order = data.sortOrDefault
    val field = if order.field == Fields.turns then F.turns else F.createdAt
    if order.order == "asc" then $sort.asc(field) else $sort.desc(field)

  def filters(data: SearchData): List[Bdoc] =
    val players = data.players
    List(
      (List(players.cleanA, players.cleanB).flatten.distinct match
        case Nil => None
        case user :: Nil => Some(Query.user(user))
        case users => Some($doc(F.playerUids.$all(users)))
      ),
      players.cleanWhite.map(user => $doc(s"${F.playerUids}.0" -> user)),
      players.cleanBlack.map(user => $doc(s"${F.playerUids}.1" -> user)),
      players.cleanWinner.map(user => $doc(F.winnerId -> user)),
      players.cleanLoser.map(Query.loss),
      data.winnerColor.map(color => $doc(F.winnerColor -> (color == 1))),
      data.status.map(id => $doc(F.status -> id)),
      data.source.map(source => $doc(F.source -> source)),
      data.mode.map(mode => if mode == 1 then Query.ranked else Query.notRanked),
      data.hasAi.map(ai => if ai == 1 then Query.hasAi else Query.noAi),
      bounds(data.aiLevelMin, data.aiLevelMax).map(range =>
        $or($doc(s"${F.whitePlayer}.ai" -> range), $doc(s"${F.blackPlayer}.ai" -> range))
      ),
      bounds(data.turnsMin, data.turnsMax).map(range => $doc(F.turns -> range)),
      data.analysed.map(Query.analysed),
      Option.when(data.dateMin.isDefined || data.dateMax.isDefined)(
        Query.createdBetween(
          data.dateMin.map(_.atStartOfDay(ZoneOffset.UTC).toInstant),
          data.dateMax.map(_.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant)
        )
      ),
      clock(data.clockInit, data.clockInc),
      duration(data.durationMin, data.durationMax)
    ).flatten

  private def bounds(low: Option[Int], high: Option[Int]): Option[Bdoc] =
    Option.when(low.isDefined || high.isDefined)(low.fold($empty)($gte(_)) ++ high.fold($empty)($lte(_)))

  // The first two bytes of the persisted clock contain the initial time and increment.
  // MongoDB bit tests operate directly on BinData, including clocks with different timer lengths.
  private def clock(initial: Option[Int], increment: Option[Int]): Option[Bdoc] =
    val bytes = List(initial.map(BinaryFormat.clock.writeClockLimit(_).toInt), increment)
    val bits = for
      (value, index) <- bytes.zipWithIndex
      byte <- value.toList
      bit <- 0 until 8
    yield (index * 8 + bit, (byte & (1 << bit)) != 0)
    Option.when(bits.nonEmpty):
      val (set, clear) = bits.partition(_._2)
      $doc(
        F.clock -> (
          Option.when(set.nonEmpty)($doc("$bitsAllSet" -> set.map(_._1))).getOrElse($empty) ++
            Option.when(clear.nonEmpty)($doc("$bitsAllClear" -> clear.map(_._1))).getOrElse($empty)
        )
      )

  private def duration(min: Option[Int], max: Option[Int]): Option[Bdoc] =
    Option.when(min.isDefined || max.isDefined):
      val elapsed = $doc("$subtract" -> $arr(s"$$${F.movedAt}", s"$$${F.createdAt}"))
      val conditions = List(
        min.map(seconds => $doc("$gte" -> $arr(elapsed, seconds * 1000))),
        max.map(seconds => $doc("$lt" -> $arr(elapsed, (seconds + 1) * 1000))),
        Some($doc("$lt" -> $arr(elapsed, 12 * 60 * 60 * 1000)))
      ).flatten
      $expr($doc("$and" -> conditions))
