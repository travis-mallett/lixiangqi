package lila.setup

import lila.xiangqi.GameVariant
import lila.xiangqi.adjudication.Ruleset

class JanggiSetupTest extends munit.FunSuite:
  private val fields = Map(
    "variant" -> "1",
    "gameVariant" -> "janggi",
    "timeMode" -> "1",
    "time" -> "10",
    "increment" -> "0",
    "days" -> "2",
    "level" -> "1",
    "color" -> "random"
  )
  given Option[lila.core.user.Me] = None

  test("correspondence turns and deadlines follow the formation chooser, then the side to move"):
    import chess.{ Black, ByColor, Rated, Status, White }
    import lila.core.game.{ Player, Source, newGame }
    import lila.core.id.GamePlayerId
    import lila.xiangqi.{ JanggiRules, Xiangqi, XiangqiRules }
    val start = newGame(
      xiangqi = JanggiRules.game(Xiangqi.Position(JanggiRules.startFen)).toOption.get,
      players = ByColor(
        Player(GamePlayerId("cho1"), White, aiLevel = None),
        Player(GamePlayerId("han1"), Black, aiLevel = None)
      ),
      rated = Rated.No,
      source = Source.Friend,
      daysPerTurn = Some(scalalib.model.Days(2)),
      pgnImport = None
    ).start.sloppy
    val waiting = start.copy(movedAt = java.time.Instant.now.minusSeconds(7200))
    assertEquals(waiting.turnColor, White)
    assert(waiting.pov(Black).isMyTurn && !waiting.pov(White).isMyTurn)
    assert(!waiting.playableBy(Black) && !waiting.playableBy(White))
    assert(waiting.pov(Black).remainingSeconds.get.value < waiting.pov(White).remainingSeconds.get.value)
    val expired = waiting.copy(movedAt = java.time.Instant.now.minusSeconds(3 * 86400))
    assert(expired.outoftime(withGrace = false))
    assertEquals(expired.copy(status = Status.Outoftime).flagged, Some(Black))

    val next = start.copy(xiangqi = JanggiRules.formation(start.xiangqi, Xiangqi.Side.Black, 1).toOption.get)
    assert(next.pov(White).isMyTurn && !next.pov(Black).isMyTurn)
    assert(!next.playableBy(Black) && !next.playableBy(White))
    val ready = next.copy(xiangqi = JanggiRules.formation(next.xiangqi, Xiangqi.Side.Red, 2).toOption.get)
    assert(ready.pov(White).isMyTurn && ready.playableBy(White))
    val move = XiangqiRules.move(ready.xiangqi, Xiangqi.Uci.unsafe("a4b4")).toOption.get
    val played = ready.copy(xiangqi = ready.xiangqi.applyMove(move).toOption.get)
    assert(played.pov(Black).isMyTurn && !played.pov(White).isMyTurn)
    assert(played.playableBy(Black) && !played.playableBy(White))
    assert(!next.abort.pov(White).isMyTurn && !next.abort.pov(Black).isMyTurn)

  test("all ten Fairy-Stockfish Janggi levels and only matching custom positions"):
    for level <- 1 to 10 do
      val bot = SetupForm.ai.bind(fields.updated("level", level.toString)).get
      assertEquals(bot.gameVariant, GameVariant.Janggi)
      assertEquals(bot.effectiveRuleset, Ruleset.Janggi)
      assertEquals(bot.level, level)
    assert(SetupForm.ai.bind(fields.updated("level", "11")).hasErrors)
    assert(
      !SetupForm.ai.bind(fields ++ Map("variant" -> "3", "fen" -> GameVariant.Janggi.startFen)).hasErrors
    )
    assert(
      SetupForm.ai.bind(fields ++ Map("variant" -> "3", "fen" -> GameVariant.Xiangqi.startFen)).hasErrors
    )

  test("casual challenges and public offers preserve Janggi in both time modes"):
    for mode <- List("1", "2") do
      val values = (fields - "level").updated("timeMode", mode)
      val friend = SetupForm.friend.bind(values).get
      assertEquals(friend.gameVariant, GameVariant.Janggi)
      assertEquals(friend.effectiveRuleset, Ruleset.Janggi)
      assert(friend.rated.no)
      assert(!friend.copy(rated = chess.Rated.Yes).validRated)
      assertEquals(SetupForm.hook.bind(values).get.gameVariant, GameVariant.Janggi)
