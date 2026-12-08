package lila.round

import reactivemongo.api.bson.*

import lila.db.dsl.{ *, given }

import Forecast.Step
import lila.xiangqi.Xiangqi

final class ForecastApi(coll: Coll, roundApi: => lila.core.round.RoundApi)(using Executor):

  private given BSONDocumentHandler[Step] = Macros.handler
  private given BSONDocumentHandler[Forecast] = Macros.handler

  // All mutations, including activation and cancellation, run in the same actor as play.
  def save(pov: Pov, steps: Forecast.Steps, expected: Long): Fu[Forecast] =
    roundApi.ask[Forecast](pov.gameId)(RoundAsyncActor.SaveForecast(pov.color, steps, expected, _))

  private[round] def saveInRound(pov: Pov, steps: Forecast.Steps, expected: Long): Fu[Forecast] =
    if !pov.game.forecastable || !Forecast.valid(steps, pov.game.ply) then fufail(Forecast.OutOfSync)
    else
      coll
        .byId[Forecast](pov.fullId)
        .flatMap: current =>
          if current.fold(0L)(_.version) != expected then fufail(Forecast.OutOfSync)
          else
            lila.mon.round.forecast.create.increment()
            store(Forecast(pov.fullId, steps, Forecast.nextDate(expected)))

  // Keep a version even while paused so a stale session cannot re-arm an old plan.
  private def store(fc: Forecast): Fu[Forecast] =
    coll.update.one($id(fc._id), fc, upsert = true).inject(fc)

  def snapshot(pov: Pov): Fu[Option[Forecast]] =
    pov.game.forecastable
      .so(coll.byId[Forecast](pov.fullId))
      .map:
        _.map(
          _.remaining(
            pov.game.ply + 1,
            pov.game.xiangqi.moves.lastOption,
            Option.when(pov.game.xiangqi.isJieqi)(pov.game.position.fen)
          )
        )

  def loadForDisplay(pov: Pov): Fu[Option[Forecast]] =
    snapshot(pov).map(_.filter(_.steps.nonEmpty))

  def nextMove(g: Game, last: Xiangqi.Uci): Fu[Option[Xiangqi.Uci]] =
    (g.forecastable && g.xiangqi.moves.lastOption.contains(last)).so:
      val pov = Pov(g, g.turnColor)
      coll
        .byId[Forecast](pov.fullId)
        .flatMapz: saved =>
          val fc = saved.remaining(
            g.ply,
            g.xiangqi.moves.dropRight(1).lastOption,
            g.xiangqi.states.dropRight(1).lastOption.filter(_ => g.xiangqi.isJieqi).map(_.fen)
          )
          fc(g, last) match
            case Some((next, move)) => store(next).inject(move.some)
            case None if saved.steps.nonEmpty && !saved.steps.exists(_.headOption.exists(_.ply > g.ply)) =>
              store(saved.copy(steps = Nil, date = Forecast.nextDate(saved.version))).inject(none)
            case _ => fuccess(none)
