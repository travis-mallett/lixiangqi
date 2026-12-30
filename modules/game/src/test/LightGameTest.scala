package lila.game

import reactivemongo.api.bson.BSONDocument
import lila.xiangqi.GameVariant

class LightGameTest extends munit.FunSuite:
  test("activity reads the bot's native game independently of chess metadata"):
    for variant <- List(GameVariant.Banqi, GameVariant.Jungle, GameVariant.Jieqi, GameVariant.Xiangqi) do
      val projected = BSONDocument(
        "_id" -> "abcdefgh",
        "s" -> chess.Status.Resign.id,
        "p1" -> BSONDocument("ai" -> 1),
        LightGame.nativeVariantField -> variant.key
      )
      val game = BSONHandlers.lightGameReader.readDocument(projected).get
      assertEquals(game.nativeVariant, variant)
      assertEquals(game.blackPlayer.aiLevel, Some(1))
      assertEquals(game.variant, chess.variant.Standard)
