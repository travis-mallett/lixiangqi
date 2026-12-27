package lila.puzzle

import play.api.data.*
import play.api.data.Forms.*
import play.api.libs.json.*
import chess.Rated

import lila.common.Form.{ into, numberIn, stringIn, typeIn, given }
import lila.common.Json.given
import scalalib.model.Days

object PuzzleForm:

  val maxStreakScore = 250
  private val maxPlies = 256
  private def validLine(line: List[String]) =
    line.nonEmpty && line.sizeIs <= maxPlies &&
      line.forall(move => move.length <= 6 && lila.xiangqi.Xiangqi.Uci.from(move).isRight)

  // The web form carries the played line as space-separated UCI. JSON batches carry a move array.
  private val playedLine = nonEmptyText(maxLength = maxPlies * 7 - 1)
    .transform[List[String]](_.split(" ", -1).toList, _.mkString(" "))
    .verifying("Invalid puzzle line", validLine)

  case class RoundData(
      win: PuzzleWin,
      rated: Rated,
      replayDays: Option[Days],
      streakId: Option[String],
      streakScore: Option[Int],
      color: Option[Color],
      trafficAttempt: Option[String] = None,
      moves: Option[Int] = None,
      elapsedMillis: Option[Int] = None,
      line: Option[List[String]] = None,
      continuation: Option[List[String]] = None
  ):
    def streakPuzzleId = streakId.flatMap(Puzzle.toId)

  case class ThemeVote(
      theme: String,
      vote: Option[Boolean]
  )

  case class ThemesVote(
      puzzleId: PuzzleId,
      themes: List[ThemeVote]
  )

  case class BatchThemesVotes(votes: List[ThemesVote])

  val round = Form(
    mapping(
      "win" -> of[PuzzleWin],
      "rated" -> boolean.into[Rated],
      "replayDays" -> optional(typeIn[Days](PuzzleDashboard.dayChoices.toSet)),
      "streakId" -> optional(nonEmptyText),
      "streakScore" -> optional(number(min = 0, max = maxStreakScore)),
      "color" -> optional(lila.common.Form.color.mapping),
      "trafficAttempt" -> optional(nonEmptyText.verifying(lila.core.traffic.TrafficEvent.validAttempt)),
      "moves" -> optional(number(min = 0, max = 10000)),
      "elapsedMillis" -> optional(number(min = 0)),
      "line" -> optional(playedLine),
      "continuation" -> optional(playedLine)
    )(RoundData.apply)(unapply)
      .verifying("Invalid puzzle continuation", data => data.continuation.isEmpty || data.line.isDefined)
  )

  val vote = Form(
    single("vote" -> boolean)
  )

  val report = Form(
    single("reason" -> nonEmptyText(1, 2000))
  )

  val themeVote = Form(
    single("vote" -> optional(boolean))
  )

  lazy val batchVotes = Form:
    mapping(
      "votes" -> list(
        mapping(
          "puzzleId" -> nonEmptyText.into[PuzzleId],
          "themes" -> list(
            mapping(
              "theme" -> nonEmptyText,
              "vote" -> optional(boolean)
            )(ThemeVote.apply)(unapply)
          ).verifying("validation:atLeastOneTheme", _.nonEmpty)
            .verifying("validation:noMoreThan500", _.sizeIs <= 500)
        )(ThemesVote.apply)(unapply)
      )
    )(BatchThemesVotes.apply)(_.votes.some)

  val difficulty = Form(
    single("difficulty" -> stringIn(PuzzleDifficulty.all.map(_.key).toSet))
  )

  object batch:
    case class Solution(
        id: PuzzleId,
        win: PuzzleWin,
        rated: Rated = Rated.Yes,
        solved: Option[Boolean] = None,
        attempt: Option[String] = None,
        moves: Option[Int] = None,
        elapsedMillis: Option[Int] = None,
        line: Option[List[String]] = None,
        continuation: Option[List[String]] = None
    )
    case class SolveData(solutions: List[Solution])
    given Reads[Solution] =
      given Reads[List[String]] = lila.common.Json.boundedListReads[String](maxPlies)
      Json
        .reads[Solution]
        .filter(JsonValidationError("Invalid puzzle attempt"))(s =>
          s.id.value.matches("[a-zA-Z0-9]{5}") && s.attempt.forall(_.matches("[0-9a-f]{32}")) &&
            s.moves.forall(n => n >= 0 && n <= 10000) && s.elapsedMillis.forall(_ >= 0) && s.line
              .forall(validLine) && s.continuation.forall(pv => s.line.isDefined && validLine(pv))
        )
    given Reads[SolveData] =
      given Reads[List[Solution]] = lila.common.Json.boundedListReads[Solution](99)
      Json.reads[SolveData]

  object bc:

    val vote = Form(single("vote" -> numberIn(Set(0, 1))))
