package lila.api

import play.api.libs.json.*
import lila.analyse.{ ExternalEngineBroker as Broker, XiangqiBook }
import lila.common.Json as Input
import lila.round.Forecast
import lila.study.{ Chapter, LocalAnalysis }
import lila.threeKingdoms.{ ConditionalMoves, LocalCompletion, RecordedAction, Rules }
import lila.traffic.ClientBatch
import lila.xiangqi.Xiangqi
import lila.xiangqi.XiangqiJson.given

class JsonInputTest extends munit.FunSuite:
  private val large = JsArray(Vector.fill(50000)(JsNumber(0)))
  private val strings = JsArray(Vector.fill(2000)(JsString("invalid")))
  private val move = JsString("a10a9")

  // Build inputs before timing. Exercise the actual macro-derived instances, including nested fields.
  private def bounded[A](limit: Int, item: JsValue)(wrap: JsArray => JsValue)(using reads: Reads[A]): Unit =
    val accepted = wrap(JsArray(Vector.fill(limit)(item)))
    assert(reads.reads(accepted).isSuccess, clues(accepted.toString.take(200)))
    val over = reads.reads(wrap(JsArray(Vector.fill(limit + 1)(item))))
    assert(over.isError)
    assertEquals(errorCount(over), 1)
    for input <- List(large, strings) do
      val json = wrap(input)
      val elapsed = List.fill(3):
        val start = System.nanoTime()
        val rejected = reads.reads(json)
        val nanos = System.nanoTime() - start
        assertEquals(errorCount(rejected), 1)
        nanos
      assert(elapsed.min < 20000000L, clues(elapsed))

  private def errorCount(result: JsResult[?]): Int = result match
    case JsError(errors) => errors.size
    case _ => fail("Expected a validation error")

  test("array readers check the count before decoding and stop at the first invalid item"):
    var calls = 0
    val item = Reads[Int]: value =>
      calls += 1
      value.validate[Int]
    val readers =
      List(Input.boundedVectorReads[Int](3)(using item), Input.boundedListReads[Int](3)(using item))
    for reader <- readers do
      calls = 0
      assert(reader.reads(large).isError)
      assert(reader.reads(JsNull).isError)
      assertEquals(calls, 0)
      val result = reader.reads(Json.arr(1, "bad", "later"))
      assertEquals(calls, 2)
      result match
        case JsError(errors) => assertEquals(errors.map(_._1).toList, List(JsPath \ 1))
        case _ => fail("Expected the first invalid index")

  test("validation summaries include only the first field and a bounded message"):
    val errors = Seq(
      (JsPath \ "moves" \ 1) -> Seq(JsonValidationError("invalid" + ("x" * 5000))),
      (JsPath \ "other") -> Seq(JsonValidationError("later"))
    )
    val summary = Input.firstErrorSummary(errors)
    assert(summary.startsWith("moves: invalid"))
    assertEquals(summary.length, 200)
    assertEquals(Input.firstErrorSummary(errors, 500).length, 256)
    assertEquals(Input.firstErrorSummary(errors, 4), "move")
    assertEquals(Input.firstErrorSummary(Nil), "Invalid JSON input")

  test("native commands retain defaults, rank ten, hidden pieces and nullable roles"):
    import Xiangqi.*
    assertEquals(Json.obj().as[Position], Position())
    val command = Json.obj(
      "moves" -> Json.arr(move),
      "reveals" -> Json.arr(JsNull),
      "knownCaptures" -> Json.obj("1" -> "r"),
      "move" -> "a4a5"
    )
    val parsed = command.as[MoveCommand]
    assertEquals(parsed.reveals, Vector(None))
    assertEquals(parsed.knownCaptures, Map("1" -> "r"))
    assertEquals(Json.toJson(parsed).as[MoveCommand], parsed)
    assertEquals(Json.obj("notation" -> "1. a4a5").as[NotationImport].notation, "1. a4a5")
    for input <- List(large, strings) do
      assert(Json.obj("notation" -> input).validate[NotationImport].isError)
    bounded[Position](1024, move)(moves => Json.obj("moves" -> moves))
    bounded[Position](1024, JsNull)(roles => Json.obj("reveals" -> roles))
    bounded[MoveCommand](1024, move)(moves => command + ("moves" -> moves))
    bounded[MoveCommand](1024, JsNull)(roles => command + ("reveals" -> roles))
    bounded[VariationCommand](1024, move)(moves => Json.obj("moves" -> moves, "variation" -> Json.arr(move)))
    bounded[VariationCommand](1024, move)(moves => Json.obj("variation" -> moves))
    bounded[NotationMoveCommand](1024, move)(moves => Json.obj("notation" -> "P9+1", "moves" -> moves))
    bounded[MoveLabelsCommand](1024, move)(moves => Json.obj("fen" -> startFen, "moves" -> moves))
    bounded[AnalysisCommand](1024, move): moves =>
      Json.obj("initialFen" -> startFen, "moves" -> moves, "moveTimeMs" -> 900, "multiPv" -> 3)
    bounded[ExplorerQuery](1024, move): moves =>
      Json.obj("initialFen" -> startFen, "moves" -> moves, "database" -> "masters", "color" -> "red")
    val captures = JsObject((1 to 1025).map(i => i.toString -> JsString("r")))
    val withCaptures = command + ("knownCaptures" -> captures)
    assert(withCaptures.validate[Position].isError)
    assert(withCaptures.validate[MoveCommand].isError)
    assert((command + ("knownCaptures" -> large)).validate[Position].isError)

  test("opening book work and private engine requests bound history, PV count and each continuation"):
    import Broker.given
    import XiangqiBook.given
    val common = Json.obj("initialFen" -> Xiangqi.startFen, "ruleset" -> "tiantian-v1")
    bounded[XiangqiBook.Request](1024, move): moves =>
      common ++ Json.obj("moves" -> moves, "metric" -> "score", "endgame" -> false)
    bounded[Broker.Request](1024, move): moves =>
      val work = common ++ Json.obj(
        "sessionId" -> "test",
        "threads" -> 1,
        "hash" -> 16,
        "multiPv" -> 1,
        "depth" -> 10,
        "moves" -> moves
      )
      Json.obj("work" -> work, "clientSecret" -> "test")
    def pv(moves: JsArray) = Json.obj("moves" -> moves, "cp" -> 10)
    def analysis(pvs: JsArray) = Json.obj("time" -> 1, "depth" -> 10, "nodes" -> 5, "pvs" -> pvs)
    bounded[Broker.Analysis](10, pv(Json.arr(move)))(analysis)
    bounded[Broker.Analysis](256, move)(moves => analysis(Json.arr(pv(moves))))
    bounded[Broker.Update](256, move): moves =>
      Json.obj("secret" -> "test", "done" -> true, "analysis" -> analysis(Json.arr(pv(moves))))

  test("study node, variation and traffic event limits apply inside the decoder"):
    import LocalAnalysis.given
    def node(moves: JsArray) =
      Json.obj("path" -> "", "evaluation" -> Json.obj("cp" -> 5, "depth" -> 12, "variation" -> moves))
    def data(nodes: JsArray) =
      Json.obj("initialFen" -> Xiangqi.startFen, "ruleset" -> "tiantian-v1", "nodes" -> nodes)
    bounded[LocalAnalysis.Data](Chapter.maxNodes + 1, node(Json.arr(move)))(data)
    bounded[LocalAnalysis.Data](12, move)(moves => data(Json.arr(node(moves))))
    val event = Json.obj(
      "id" -> "id123456",
      "at" -> 1L,
      "visit" -> "visit123",
      "session" -> "session1",
      "kind" -> "page",
      "dimensions" -> Json.obj(),
      "values" -> Json.obj()
    )
    bounded[ClientBatch](20, event)(events => Json.obj("browser" -> "browser1", "events" -> events))
    val fields = JsObject((1 to 1000).map(i => i.toString -> JsNumber(0)))
    assert(
      Json
        .obj("browser" -> "browser1", "events" -> Json.arr(event + ("values" -> fields)))
        .validate[ClientBatch]
        .isError
    )

  test("forecasts and conditional plans bound both dimensions and preserve a full line"):
    val step = Json.obj("ply" -> 1, "uci" -> move, "san" -> "车九进一", "fen" -> Xiangqi.startFen)
    val action = Json.obj("action" -> "a", "actor" -> "red")
    bounded[Forecast.Steps](30, Json.arr(step))(identity)(using Forecast.stepsReads)
    bounded[Forecast.Steps](30, step)(line => Json.arr(line))(using Forecast.stepsReads)
    bounded[ConditionalMoves.Lines](30, Json.arr(action))(identity)(using ConditionalMoves.linesReads)
    bounded[ConditionalMoves.Lines](30, action)(line => Json.arr(line))(using ConditionalMoves.linesReads)
    val plan = JsArray(Vector.fill(30)(JsArray(Vector.fill(30)(step))))
    assert(Forecast.stepsReads.reads(plan).isSuccess)
    val body = Json.obj("steps" -> plan, "forecastVersion" -> 1234567890123L)
    assert(Json.toBytes(body).length <= Forecast.maxBytes)
    val recorded = JsArray(Vector.fill(100)(action))
    import ConditionalMoves.given
    val saved = Json.obj("recorded" -> recorded, "lines" -> Json.arr(Json.arr(action)))
    assertEquals(saved.as[ConditionalMoves.Plan].recorded.size, 100)

  test("guest saves bound events and each clock vector during decoding"):
    def event(clocks: JsArray) =
      Json.obj("action" -> "a", "actor" -> "red", "at" -> 1000L, "clocks" -> clocks)
    given Reads[Vector[RecordedAction]] = LocalCompletion.eventsReads
    bounded[Vector[RecordedAction]](Rules.maxPlies, event(Json.arr(100, 100, 100)))(identity)
    bounded[Vector[RecordedAction]](3, JsNumber(100))(clocks => Json.arr(event(clocks)))
    assert(Json.arr(event(Json.arr(1, "bad", 3))).validate[Vector[RecordedAction]].isError)
