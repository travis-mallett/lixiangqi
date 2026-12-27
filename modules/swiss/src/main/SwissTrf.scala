package lila.swiss

import org.apache.pekko.stream.scaladsl.*
import reactivemongo.api.bson.*

import java.nio.charset.StandardCharsets.UTF_8

import lila.db.dsl.{ *, given }

// https://www.fide.com/FIDE/handbook/C04Annex2_TRF16.pdf
private final class SwissTrf(
    sheetApi: SwissSheetApi,
    mongo: SwissMongo,
    baseUrl: lila.core.config.BaseUrl
)(using Executor):

  def apply(swiss: Swiss, sorted: Boolean): Source[String, ?] = Source.futureSource:
    fetchPlayerIds(swiss).map { apply(swiss, _, sorted) }

  def apply(
      swiss: Swiss,
      playerIds: PlayerIds,
      sorted: Boolean,
      asciiNames: Boolean = false
  ): Source[String, ?] =
    SwissPlayer.fields: f =>
      tournamentLines(swiss)
        .concat(forbiddenPairings(swiss, playerIds))
        .concat:
          sheetApi
            .source(swiss, sort = sorted.so($doc(f.rating -> -1)))
            .map(SwissTrf.playerLine(swiss, playerIds, asciiNames).tupled)

  private def tournamentLines(swiss: Swiss) =
    Source(
      List(
        s"012 ${swiss.name}",
        s"022 $baseUrl/swiss/${swiss.id}",
        s"032 Lixiangqi",
        s"042 ${dateFormatter.print(swiss.startsAt)}",
        s"052 ${swiss.finishedAt.so(dateFormatter.print)}",
        s"062 ${swiss.nbPlayers}",
        s"092 Individual: Swiss-System",
        s"102 $baseUrl/swiss",
        s"XXR ${swiss.settings.nbRounds}",
        s"XXC ${Color.fromWhite(swiss.id.value(0).toInt % 2 == 0).name}1"
      )
    )

  import java.time.format.{ DateTimeFormatter, FormatStyle }
  val dateFormatter = DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)

  def fetchPlayerIds(swiss: Swiss): Fu[PlayerIds] =
    SwissPlayer.fields: p =>
      mongo.player
        .aggregateOne(): framework =>
          import framework.*
          Match($doc(p.swissId -> swiss.id)) -> List(
            Sort(Descending(p.rating)),
            Group(BSONNull)("us" -> PushField(p.userId))
          )
        .map:
          ~_.flatMap(_.getAsOpt[List[UserId]]("us"))
        .map:
          _.mapWithIndex: (userId, index) =>
            (userId, index + 1)
          .toMap

  private def forbiddenPairings(swiss: Swiss, playerIds: PlayerIds): Source[String, ?] =
    if swiss.settings.forbiddenPairings.isEmpty then Source.empty[String]
    else
      Source.fromIterator: () =>
        swiss.settings.forbiddenPairings.linesIterator.flatMap:
          _.trim.toLowerCase.split(' ').map(_.trim) match
            case Array(u1, u2) if u1 != u2 =>
              for
                id1 <- playerIds.get(UserId(u1))
                id2 <- playerIds.get(UserId(u2))
              yield s"XXP $id1 $id2"
            case _ => none

private object SwissTrf:

  private val nameBytes = 33 // columns 15 through 47

  private def displayName(name: String): String =
    val bytes = name.getBytes(UTF_8)
    if bytes.length <= nameBytes then name
    else
      // The first excluded byte must not be a continuation of a character in the prefix.
      var end = nameBytes
      while (bytes(end) & 0xc0) == 0x80 do end -= 1
      new String(bytes, 0, end, UTF_8)

  def playerLine(
      swiss: Swiss,
      playerIds: PlayerIds,
      asciiNames: Boolean
  )(p: SwissPlayer, pairings: Map[SwissRoundNumber, SwissPairing], sheet: SwissSheet): String =
    val id = playerIds.getOrElse(p.userId, 0)
    val name = if asciiNames then s"player-$id" else displayName(p.userId.value)
    val fields = List(
      3 -> "001",
      8 -> id.toString,
      (14 + name.getBytes(UTF_8).length) -> name,
      52 -> p.rating.toString,
      84 -> String.format(java.util.Locale.ROOT, "%.1f", Float.box(sheet.points.value))
    ) ::: {
      swiss.allRounds.zip(sheet.outcomes).flatMap { (rn, outcome) =>
        val pairing = pairings.get(rn)
        List(
          95 -> pairing.map(_.opponentOf(p.userId)).flatMap(playerIds.get).so(_.toString),
          97 -> pairing.map(_.colorOf(p.userId)).so(_.fold("w", "b")),
          99 -> {
            import SwissSheet.Outcome.*
            outcome match
              case Absent => "-"
              case Late => "H"
              case Bye => "U"
              case Draw => "="
              case Win => "1"
              case Loss => "0"
              case Ongoing => "Z"
              case ForfeitLoss => "-"
              case ForfeitWin => "+"
          }
        ).map: (l, s) =>
          (l + (rn.value - 1) * 10, s)
      }
    } ::: {
      p.absent && swiss.round.value < swiss.settings.nbRounds
    }.so:
      List( // http://www.rrweb.org/javafo/aum/JaVaFo2_AUM.htm#_Unusual_info_extensions
        95 -> "0000",
        97 -> "",
        99 -> "-"
      ).map { (l, s) => (l + swiss.round.value * 10, s) }
    formatLine(fields)

  private def formatLine(fields: List[(Int, String)]): String =
    val line = new StringBuilder
    var written = 0
    fields.foreach: (end, text) =>
      val padding = end - written - text.getBytes(UTF_8).length
      require(padding >= 0, s"Overlapping TRF field at column $end")
      line.append(" " * padding).append(text)
      written = end
    line.result()
