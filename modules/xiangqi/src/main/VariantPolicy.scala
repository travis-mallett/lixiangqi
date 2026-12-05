package lila.xiangqi

/** Product capabilities, separate from a variant's rules and board geometry. */
object VariantPolicy:
  val main: List[GameVariant] =
    List(GameVariant.Xiangqi, GameVariant.Jieqi, GameVariant.Banqi, GameVariant.MiniXiangqi)
  val catalogue: List[GameVariant] =
    List(GameVariant.Manchu, GameVariant.ThreeKingdoms, GameVariant.Jungle, GameVariant.Janggi)
  val studyVariants: List[GameVariant] = GameVariant.values.filter(_ != GameVariant.ThreeKingdoms).toList
  def hasRanks(variant: GameVariant): Boolean = main.contains(variant)
  def isCatalogue(variant: GameVariant): Boolean = catalogue.contains(variant)
  def communityContent(variant: GameVariant): Boolean = hasRanks(variant)
  def study(variant: GameVariant): Boolean = variant != GameVariant.ThreeKingdoms
