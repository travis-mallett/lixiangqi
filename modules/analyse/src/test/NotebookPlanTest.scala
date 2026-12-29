package lila.analyse

import scala.concurrent.{ Await, Future }
import play.api.libs.json.{ JsObject, Json }
import reactivemongo.api.AsyncDriver

import lila.tree.{ Node, Root }
import lila.xiangqi.{ Jieqi, Xiangqi, XiangqiRules }
import lila.xiangqi.adjudication.Ruleset

class NotebookPlanTest extends munit.FunSuite:
  test("a native notebook keeps alternative Jieqi captures on the same square separate"):
    val start = XiangqiRules.initialGame(Some(Jieqi.startFen), Ruleset.Jieqi).fold(fail(_), identity)
    def branch(role: String) =
      val move = Jieqi.analysisMove(start, Xiangqi.Uci.unsafe("b3b10"), Some("cannon"), Some(role))
      val game = move.flatMap(start.applyMove).fold(fail(_), identity)
      Root.fromGame(game).children.first.get
    val tree = Root.fromGame(start).addChild(branch("horse")).addChild(branch("elephant"))
    val root = Node.writeJson(tree)
    val children = (root \ "children").as[List[JsObject]]
    assertEquals(
      children.map(c => (c \ "id").as[String]),
      List("b3b10~cannon~horse", "b3b10~cannon~elephant")
    )
    assert(GameNotebook.validTree(Json.obj("root" -> root), Jieqi.startFen))
    val duplicate = children.last ++ Json.obj("id" -> "b3b10~cannon~horse")
    val broken = root ++ Json.obj("children" -> List(children.head, duplicate))
    assert(!GameNotebook.validTree(Json.obj("root" -> broken), Jieqi.startFen))

  test("one malformed or oversized staged line invalidates the entire notebook update"):
    val cycle = Vector("b1c3", "b10c8", "c3b1", "c8b10")
    val moves = Vector.fill(8)(cycle).flatten.map(Xiangqi.Uci.unsafe)
    val game = XiangqiRules.game(Xiangqi.Position(moves = moves)).fold(fail(_), identity)
    val root = Node.writeJson(Root.fromGame(game))
    val steps = game.moves.indices.toList.map: index =>
      val state = game.states(index + 1)
      Json.obj("ply" -> state.ply, "uci" -> moves(index).value, "fen" -> state.fen, "san" -> game.wxf(index))
    def valid(lines: List[List[JsObject]]) =
      val premoves = Json.obj("anchor" -> Json.arr(), "lines" -> lines)
      GameNotebook.validTree(Json.obj("root" -> root, "premoves" -> premoves), Xiangqi.startFen)

    val full = steps.take(30)
    val lines = (1 to 30).toList.map(n => full.take(n))
    assert(valid(lines))
    val alternate =
      XiangqiRules.game(Xiangqi.Position(moves = Vector(Xiangqi.Uci.unsafe("a4a5")))).fold(fail(_), identity)
    val extra = List(
      Json.obj("ply" -> 1, "uci" -> "a4a5", "fen" -> alternate.states.last.fen, "san" -> alternate.wxf.last)
    )
    assert(valid(lines.tail :+ extra))
    assert(!valid(lines :+ extra))
    assert(!valid(List(full, steps.take(31))))
    assert(!valid(List(full, Nil)))
    for invalid <- List(steps(1) - "fen", steps(1) - "san", steps(1) ++ Json.obj("uci" -> "b11c8")) do
      assert(!valid(List(full, List(steps.head, invalid))))

  test("competing tabs save exactly one private tree per revision without touching another game or player"):
    val uri = sys.env.get("LIXIANGQI_ANALYSIS_TEST_URI")
    assume(uri.isDefined)
    given Executor = scala.concurrent.ExecutionContext.global
    def await[A](f: Fu[A]): A = Await.result(f, 30.seconds)
    val driver = new AsyncDriver()
    try
      val connection = await(driver.connect(uri.get))
      val db = await(connection.database("notebook_test_" + java.util.UUID.randomUUID().toString))
      try
        val notebooks = new GameNotebook(db.collection("game_notebook"))
        val alice = UserId("alice")
        val bob = UserId("bob")
        val game = GameId("notebook")
        val other = GameId("noteboo2")
        val empty = Json.obj("revision" -> 0)
        def tree(move: String) =
          val position = Xiangqi.Position(moves = Vector(Xiangqi.Uci.unsafe(move)))
          val root = Root.fromGame(XiangqiRules.game(position).fold(fail(_), identity))
          Json.obj("root" -> Node.writeJson(root))
        val privateLine = tree("e4e5")
        assertEquals(await(notebooks.get(game, alice)), empty)
        assert(await(notebooks.save(game, bob, 0, privateLine)))
        assert(await(notebooks.save(other, alice, 0, privateLine)))
        for (revision, moves) <- List(0 -> List("b1c3", "h1g3"), 1 -> List("a4a5", "i4i5")) do
          val drafts = moves.map(tree)
          val results = await(Future.sequence(drafts.map(notebooks.save(game, alice, revision, _))))
          assertEquals(results.count(identity), 1)
          val accepted = drafts(results.indexOf(true))
          assert(!await(notebooks.save(game, alice, revision, privateLine)))
          assertEquals(
            await(notebooks.get(game, alice)),
            Json.obj("revision" -> (revision + 1), "data" -> accepted)
          )
        val unchanged = Json.obj("revision" -> 1, "data" -> privateLine)
        assertEquals(await(notebooks.get(game, bob)), unchanged)
        assertEquals(await(notebooks.get(other, alice)), unchanged)
        assertEquals(await(notebooks.get(other, bob)), empty)
      finally await(db.drop())
    finally await(driver.close())
