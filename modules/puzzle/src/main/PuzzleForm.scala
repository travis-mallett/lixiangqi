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

  case class RoundData(
      win: PuzzleWin,
      rated: Rated,
      replayDays: Option[Days],
      streakId: Option[String],
      streakScore: Option[Int],
      color: Option[Color],
      trafficAttempt: Option[String] = None,
      moves: Option[Int] = None,
      elapsedMillis: Option[Int] = None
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
      "elapsedMillis" -> optional(number(min = 0))
    )(RoundData.apply)(unapply)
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
        elapsedMillis: Option[Int] = None
    )
    case class SolveData(solutions: List[Solution])
    given Reads[Solution] = Json
      .reads[Solution]
      .filter(JsonValidationError("Invalid puzzle attempt"))(s =>
        s.attempt.forall(_.matches("[0-9a-f]{32}")) &&
          s.moves.forall(n => n >= 0 && n <= 10000) && s.elapsedMillis.forall(_ >= 0)
      )
    given Reads[SolveData] = Json.reads
    def isValid(js: JsValue): Boolean = js.arr("solutions").forall(_.value.sizeIs < 100)

  object bc:

    val round = Form(
      mapping(
        "win" -> text
      )(w => RoundData(win = PuzzleWin(w == "1" || w == "true"), rated = Rated.Yes, none, none, none, none))(
        _ => none
      )
    )

    val vote = Form(single("vote" -> numberIn(Set(0, 1))))

    case class SolutionBc(id: Long, win: PuzzleWin)
    case class SolveDataBc(solutions: List[SolutionBc])
    given Reads[SolutionBc] = Json.reads
    given Reads[SolveDataBc] = Json.reads
