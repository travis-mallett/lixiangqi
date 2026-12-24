package lila.puzzle

final case class PuzzleSelection(angle: PuzzleAngle, settings: PuzzleSettings, count: Int)

object PuzzleSelection:
  def parse(
      angle: String,
      difficulty: Option[String],
      color: Option[String],
      nb: Option[String],
      defaultCount: Int
  ): Either[String, PuzzleSelection] =
    for
      theme <- PuzzleAngle.find(angle).toRight("Unknown puzzle angle")
      level <- difficulty.traverse(PuzzleDifficulty.find).toRight("Unknown puzzle difficulty")
      side <- color
        .traverse {
          case "red" => Some(Color.white)
          case name => Color.fromName(name)
        }
        .toRight("Unknown puzzle color")
      count <- nb
        .fold(Option(defaultCount))(_.toIntOption)
        .filter(n => n >= 0 && n <= 50)
        .toRight("nb must be an integer from 0 to 50")
    yield PuzzleSelection(theme, PuzzleSettings(level.getOrElse(PuzzleDifficulty.default), side), count)
