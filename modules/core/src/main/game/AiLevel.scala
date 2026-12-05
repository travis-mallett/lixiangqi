package lila.core.game

/** Public computer difficulty range, shared by setup and game search. */
object AiLevel:
  val levels = (1 to 720).toList

  /** The ten main setup choices, displayed as difficulty 0 through 9. */
  val customLevels = List(1, 9, 98, 187, 276, 364, 453, 542, 631, 720)

  def engineName(variant: lila.xiangqi.GameVariant): String = variant match
    case lila.xiangqi.GameVariant.Janggi => "Fairy-Stockfish"
    case lila.xiangqi.GameVariant.Jungle => "JungleFish"
    case lila.xiangqi.GameVariant.Banqi => "BanqiFish"
    case _ => "Pikafish"

  def name(level: Int, variant: lila.xiangqi.GameVariant = lila.xiangqi.GameVariant.Xiangqi): Option[String] =
    Option.when(level >= 1 && level <= variant.maxBotLevel)(s"${engineName(variant)} level $level")

  def displayName(level: Int): String = displayName(level, lila.xiangqi.GameVariant.Xiangqi)
  def displayName(level: Int, variant: lila.xiangqi.GameVariant): String =
    name(level, variant).getOrElse(s"AI level $level")
