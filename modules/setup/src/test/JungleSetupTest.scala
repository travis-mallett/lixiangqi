package lila.setup

import lila.xiangqi.GameVariant
import lila.xiangqi.adjudication.Ruleset

class JungleSetupTest extends munit.FunSuite:
  private val fields = Map(
    "variant" -> "1",
    "gameVariant" -> "jungle",
    "timeMode" -> "1",
    "time" -> "10",
    "increment" -> "0",
    "days" -> "2",
    "level" -> "1",
    "color" -> "random"
  )
  given Option[lila.core.user.Me] = None

  test("all ten JungleFish levels and only matching custom positions"):
    for level <- 1 to 10 do
      val bot = SetupForm.ai.bind(fields.updated("level", level.toString)).get
      assertEquals(bot.gameVariant, GameVariant.Jungle)
      assertEquals(bot.effectiveRuleset, Ruleset.Jungle)
      assertEquals(bot.level, level)
    assert(SetupForm.ai.bind(fields.updated("level", "11")).hasErrors)
    assert(
      !SetupForm.ai.bind(fields ++ Map("variant" -> "3", "fen" -> GameVariant.Jungle.startFen)).hasErrors
    )
    assert(
      SetupForm.ai.bind(fields ++ Map("variant" -> "3", "fen" -> GameVariant.Xiangqi.startFen)).hasErrors
    )

  test("casual challenges and public offers preserve Jungle in both time modes"):
    for mode <- List("1", "2") do
      val values = (fields - "level").updated("timeMode", mode)
      val friend = SetupForm.friend.bind(values).get
      assertEquals(friend.gameVariant, GameVariant.Jungle)
      assertEquals(friend.effectiveRuleset, Ruleset.Jungle)
      assert(friend.rated.no)
      assert(!friend.copy(rated = chess.Rated.Yes).validRated)
      assertEquals(SetupForm.hook.bind(values).get.gameVariant, GameVariant.Jungle)
