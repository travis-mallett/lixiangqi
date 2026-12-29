package lila.analyse

import chess.{ ByColor, Rated }
import play.api.libs.json.{ JsObject, Json }
import reactivemongo.api.bson.BSONDocument

import lila.core.game.Source
import lila.tree.{ ExportOptions, XiangqiTreeJson }
import lila.xiangqi.{ Xiangqi, XiangqiRules }

class PublishedVariationTest extends munit.FunSuite:
  import AnalyseBsonHandlers.given

  private val codec = summon[lila.db.BSON[Analysis]]
  private val id = GameId("analysed")
  private val position = Xiangqi.Position(moves = Vector("b1c3", "a7a6").map(Xiangqi.Uci.unsafe))
  private val game = XiangqiRules.game(position).fold(fail(_), identity)
  private val line = List("b10c8", "h1g3", "h10g8")
  private def build(variation: List[String]) =
    GameAnalysisImport.build(
      Analysis.Id(id),
      game,
      List(
        Json.obj("cp" -> 0, "depth" -> 24, "pv" -> List("b1c3")),
        Json.obj("cp" -> 0, "depth" -> 23, "pv" -> variation),
        Json.obj("cp" -> 1000, "depth" -> 25, "pv" -> List("h1g3"))
      )
    )

  test("a published alternative survives BSON and branches from the position before Black's blunder"):
    val restored = codec.read(codec.write(build(line)))
    val info = (XiangqiAnalysis.json(restored) \ "infos")(1)
    assertEquals((info \ "ply").as[Int], 2)
    assertEquals((info \ "best").as[String], "b10c8")
    assertEquals((info \ "variation").as[List[String]], line)
    assertEquals((info \ "cp").as[Int], 1000)
    val played = lila.core.game
      .newGame(
        xiangqi = game,
        players = ByColor(color => lila.game.Player.makeAnon(color)),
        rated = Rated.No,
        source = Source.Friend,
        pgnImport = None
      )
      .withId(id)
      .copy(status = chess.Status.Draw)
    val tree = XiangqiTreeJson(played, Some(restored), ExportOptions.default)
    val replies = ((tree \ "children")(0) \ "children").as[List[JsObject]]
    assertEquals(replies.map(r => (r \ "uci").as[String]), List("a7a6", "b10c8"))
    assertEquals((replies.head \ "fen").as[String], game.state.fen)
    val suggestion = replies(1)
    assert((suggestion \ "comp").as[Boolean])
    val next = (suggestion \ "children")(0)
    assertEquals((next \ "uci").as[String], "h1g3")
    val end = (next \ "children")(0)
    assertEquals((end \ "uci").as[String], "h10g8")
    val alternative = position.copy(moves = ("b1c3" :: line).map(Xiangqi.Uci.unsafe).toVector)
    assertEquals((end \ "fen").as[String], XiangqiRules.position(alternative).fold(fail(_), identity).fen)

  test("a legal best move cannot hide an illegal continuation deeper in the principal variation"):
    assertEquals(build(line).infos.last.best, Some("b10c8"))
    intercept[IllegalArgumentException](build(List("b10c8", "h1g3", "b10a8")))

  test("unsupported move formats and damaged stored variations cannot produce partial replay advice"):
    val valid = codec.write(build(line))
    assert(codec.readTry(valid).isSuccess)
    assert(codec.readTry(valid -- "moveFormat").isFailure)
    assert(codec.readTry((valid -- "moveFormat") ++ BSONDocument("moveFormat" -> "foreign")).isFailure)
    val raw = valid.getAsTry[String]("data").get
    assert(raw.contains("h10g8"))
    val damaged = (valid -- "data") ++ BSONDocument("data" -> raw.replace("h10g8", "h11g8"))
    assert(codec.readTry(damaged).isFailure)
