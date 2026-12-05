package controllers
package analysisApi

import play.api.libs.json.{ Json, JsError, JsValue, Reads, Writes }

import lila.app.{ *, given }
import lila.common.Json.given
import lila.xiangqi.{ Xiangqi, XiangqiRules, XiangqiNotation }
import lila.xiangqi.XiangqiJson.given

final class AnalysisApi(env: Env) extends LilaController(env):

  def catalogAnalysis(id: String) = Open:
    if !lila.analyse.GameAnalysisImport.validCatalogId(id) then BadRequest(jsonError("Invalid catalog ID"))
    else
      env.analyse.repo
        .byId(lila.tree.Analysis.Id.Catalog(id))
        .map: analysis =>
          Ok(Json.obj("analysis" -> analysis.map(lila.analyse.XiangqiAnalysis.json))).noCache

  def position(strict: Boolean) = AnonBodyOf(parse.json): body =>
    nativeJson[Xiangqi.Position, Xiangqi.State](body): input =>
      if strict then
        XiangqiRules.validateStandardPosition(input.initialFen).flatMap(_ => XiangqiRules.position(input))
      else XiangqiRules.position(input)

  def move = AnonBodyOf(parse.json): body =>
    nativeJson[Xiangqi.MoveCommand, Xiangqi.MoveResult](body): command =>
      XiangqiRules
        .game(
          Xiangqi.Position(
            command.initialFen,
            command.moves,
            command.ruleset,
            command.reveals,
            command.knownCaptures
          )
        )
        .flatMap: game =>
          if game.isBanqi then lila.xiangqi.Banqi.advance(game, command.move, command.reveal)
          else if game.isJieqi then
            lila.xiangqi.Jieqi.analysisMove(game, command.move, command.reveal, command.captureReveal)
          else XiangqiRules.move(game, command.move)

  def variation = AnonBodyOf(parse.json): body =>
    nativeJson[Xiangqi.VariationCommand, Xiangqi.VariationResult](body)(XiangqiRules.variation)

  def moveLabels = AnonBodyOf(parse.json(4096)): body =>
    nativeJson[Xiangqi.MoveLabelsCommand, Map[String, Xiangqi.MoveLabels]](body)(XiangqiRules.moveLabels)

  def notationMove = AnonBodyOf(parse.json): body =>
    nativeJson[Xiangqi.NotationMoveCommand, Xiangqi.MoveResult](body): input =>
      for
        _ <- Either.cond(input.notation.length <= 32, (), "Move notation is too long")
        game <- lila.xiangqi.XiangqiEvaluation.game(
          Xiangqi.Position(input.initialFen, input.moves, input.ruleset)
        )
        move <- XiangqiRules.resolveNotation(game, input.notation)
        result <- XiangqiRules.move(game, move)
      yield result

  private val motifsCache = env.memo.cacheApi
    .notLoadingSync[Xiangqi.Position, Either[String, lila.xiangqi.XiangqiMotifs.Motifs]](
      256,
      "xiangqi.motifs"
    ):
      _.maximumSize(256).expireAfterWrite(5.minutes).build()

  def motifs = AnonBodyOf(parse.json): body =>
    nativeJson[Xiangqi.Position, lila.xiangqi.XiangqiMotifs.Motifs](body): position =>
      motifsCache.get(position, lila.xiangqi.XiangqiMotifs.apply)

  def book = AnonBodyOf(parse.json(100_000)): body =>
    body
      .validate[lila.analyse.XiangqiBook.Request]
      .fold(
        errors => fuccess(BadRequest(jsonError(JsError.toJson(errors).toString))),
        request =>
          env.analyse
            .xiangqiBook(request)
            .map(
              _.fold(
                error => BadRequest(jsonError(error)),
                result => JsonOk(Json.toJson(result))
              )
            )
      )

  // Repeated short wiki examples share parsed positions. Long user imports remain uncached.
  private val notationCache = env.memo.cacheApi
    .notLoadingSync[Xiangqi.NotationImport, Either[String, Xiangqi.ImportedMoveTree]](64, "xiangqi.notation"):
      _.maximumSize(64).expireAfterWrite(10.minutes).build()

  def importNotation(strict: Boolean) = AnonBodyOf(parse.json): body =>
    nativeJson[Xiangqi.NotationImport, Xiangqi.ImportedMoveTree](body): command =>
      def run =
        if command.notation.length <= 4000 then notationCache.get(command, XiangqiNotation.importTree)
        else XiangqiNotation.importTree(command)
      if strict then
        run.flatMap(result => XiangqiRules.validateStandardPosition(result.initialFen).map(_ => result))
      else run

  private def nativeJson[A: Reads, B: Writes](body: JsValue)(run: A => Either[String, B]) =
    body
      .validate[A]
      .fold(
        errors => fuccess(BadRequest(jsonError(JsError.toJson(errors).toString))),
        command =>
          fuccess:
            run(command).fold(
              error => BadRequest(jsonError(error)),
              result => JsonOk(Json.toJson(result))
            )
      )
