package lila.analyse

import play.api.libs.json.Json

class GameNotebookTest extends munit.FunSuite:
  private def node(ply: Int) = Json.obj(
    "ply" -> ply,
    "fen" -> "position",
    "state" -> Json.obj("ply" -> ply, "fen" -> "position", "turn" -> "red", "legalMoves" -> Json.arr("a1a2")),
    "children" -> Json.arr()
  )

  test("only well-formed branches from the game's initial position can replace the saved tree"):
    val child = node(1) ++ Json.obj("uci" -> "a1a2", "id" -> "a1a2~advisor")
    def tree(children: play.api.libs.json.JsObject*) =
      Json.obj("root" -> (node(0) ++ Json.obj("children" -> children)))
    assert(GameNotebook.validTree(tree(child), "position"))
    assert(!GameNotebook.validTree(tree(child), "other"))
    assert(!GameNotebook.validTree(tree(child, child), "position"))
    assert(!GameNotebook.validTree(tree(child ++ Json.obj("id" -> "a1a2~/bad")), "position"))
    assert(!GameNotebook.validTree(tree(child ++ Json.obj("ply" -> 4)), "position"))
    assert(!GameNotebook.validTree(tree(child) ++ Json.obj("premoves" -> Json.obj()), "position"))

  test("Three Kingdoms rejects invalid parents, actions and duplicate branches"):
    val root =
      Json.obj("parent" -> -1, "actor" -> "red", "action" -> "", "marks" -> Json.arr(), "comment" -> "")
    val child = root ++ Json.obj("parent" -> 0, "action" -> "move")
    def valid(nodes: play.api.libs.json.JsObject*) = GameNotebook.validKingdom(
      Json.obj(
        "root" -> Json.obj(
          "format" -> "LiXiangQi Three Kingdoms analysis",
          "formatVersion" -> 1,
          "initial" -> "position",
          "rules" -> "threeKingdoms-v1",
          "nodes" -> nodes
        )
      ),
      "position",
      "red",
      _ == "move"
    )
    assert(valid(root, child))
    assert(!valid(root, child, child))
    assert(!valid(root, child ++ Json.obj("parent" -> 1)))
    assert(!valid(root, child ++ Json.obj("action" -> "invalid")))
