package lila.round

import lila.xiangqi.Xiangqi

class RematcherTest extends munit.FunSuite:

  test("rematch keeps an explicit nondefault ruleset"):
    val game = Xiangqi.Game.initial.copy(ruleset = lila.xiangqi.adjudication.Ruleset.Unrestricted)
    assertEquals(Rematcher.reset(game).ruleset, game.ruleset)

  test("rematch resets a standard Xiangqi game to its canonical root"):
    val moved = Xiangqi.Game.initial.copy(
      moves = Vector(Xiangqi.Uci.unsafe("a4a5")),
      wxf = Vector("P9+1"),
      states = Vector(
        Xiangqi.Game.initial.state,
        Xiangqi.Game.initial.state.copy(
          ply = 1,
          turn = Xiangqi.Side.Black,
          fen = "rnbakabnr/9/1c5c1/2p1p1p1p/p8/9/P1P1P1P1P/1C5C1/9/RNBAKABNR b - - 1 1"
        )
      )
    )
    assertEquals(Rematcher.reset(moved), Xiangqi.Game.initial)

  test("rematch preserves a custom Xiangqi root"):
    val fen = "4k4/9/9/9/9/9/9/9/9/4K4 b - - 0 7"
    val root = Xiangqi.Game.initial.state.copy(fen = fen, ply = 13, turn = Xiangqi.Side.Black)
    val custom = Xiangqi.Game.fromState(fen, root).fold(fail(_), identity)
    assertEquals(Rematcher.reset(custom), custom)

  private def friendGame(variant: lila.xiangqi.GameVariant) =
    val position = lila.xiangqi.XiangqiRules
      .initialGame(Some(variant.startFen), variant.defaultRuleset)
      .fold(fail(_), identity)
    lila.core.game
      .newGame(
        xiangqi = position,
        players = chess.ByColor: color =>
          lila.game.Player.makeAnon(color).copy(userId = Some(UserId(color.name)), isOfferingDraw = true),
        rated = chess.Rated.No,
        source = lila.core.game.Source.Friend,
        pgnImport = None
      )
      .withId(GameId("original"))

  test("rankless rematches give both accounts fresh seats and redirect each to its own seat"):
    import lila.xiangqi.GameVariant
    for variant <- List(GameVariant.Jungle, GameVariant.Manchu, GameVariant.Xiangqi) do
      val original = friendGame(variant)
      val next = original.copy(
        id = GameId("rematch1"),
        players = Rematcher.players(original, chess.ByColor(_ => None))
      )
      val stored = lila.game.BSONHandlers.gameHandler.write(next)
      assertEquals(
        stored.getAsOpt[List[String]]("us"),
        Some(original.players.all.reverse.map(_.userId.get.value))
      )
      assertEquals(stored.getAsOpt[String]("is"), Some(next.whitePlayer.id.value + next.blackPlayer.id.value))
      val redirects =
        Rematcher.redirectEvents(original, next).collect { case r: lila.game.Event.RedirectOwner => r }
      assertEquals(redirects.size, 2)
      for old <- original.players.all do
        val seat = next.player(!old.color)
        assertEquals(seat.userId, old.userId)
        assertEquals(seat.rank, None)
        assert(!seat.isOfferingDraw)
        assertNotEquals(seat.id, old.id)
        val redirect = redirects.find(_.color == old.color).get
        assertEquals(redirect.id, next.fullIdOf(seat.color))
        assertEquals(redirect.cookie, None)

  test("same-color rematches send the account and guest to their respective seats"):
    val game = friendGame(lila.xiangqi.GameVariant.Xiangqi)
    val original =
      game.copy(players = game.players.map(p => if p.color.white then p else p.copy(userId = None)))
    val next = original.copy(id = GameId("rematch2"))
    val redirects =
      Rematcher.redirectEvents(original, next).collect { case r: lila.game.Event.RedirectOwner => r }
    assertEquals(redirects.size, 2)
    for redirect <- redirects do
      assertEquals(redirect.id, next.fullIdOf(redirect.color))
      assertEquals(redirect.cookie, lila.game.AnonCookie.json(next.pov(redirect.color)))

  test("guest rematches give both guests the cookie for their new color"):
    val game = friendGame(lila.xiangqi.GameVariant.Xiangqi)
    val original = game.copy(players = game.players.map(_.copy(userId = None)))
    val next =
      original.copy(id = GameId("rematch3"), players = Rematcher.players(original, chess.ByColor(_ => None)))
    for old <- original.players.all do
      val seat = original.pov(old.color).inRematch(next).get
      assertEquals(seat.color, !old.color)
      assert(lila.game.AnonCookie.json(seat).isDefined)
