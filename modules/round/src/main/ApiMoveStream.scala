package lila.round

import org.apache.pekko.stream.scaladsl.*
import chess.{ ByColor, Centis }
import play.api.libs.json.*

import lila.common.Bus
import lila.common.Json.given
import lila.core.game.FinishGame
import lila.game.GameRepo
import lila.game.actorApi.{ BoardTakeback, MoveGameEvent }
import lila.xiangqi.Xiangqi

final class ApiMoveStream(
    gameRepo: GameRepo,
    proxyRepo: GameProxyRepo,
    gameJsonView: lila.game.JsonView,
    lightUserApi: lila.user.LightUserApi
)(using Executor):

  def apply(game: Game, delayMoves: Boolean): Source[JsObject, ?] =
    Source.futureSource:
      for
        initialFen <- gameRepo.initialFen(game)
        lightUsers <- lightUserApi.asyncManyOptions(game.players.mapList(_.userId))
      yield
        def metadata(g: Game, full: Boolean) =
          val base = if full then gameJsonView.base(g, initialFen) else gameJsonView.immutable(g, initialFen)
          base ++ Json.obj(
            "players" -> JsObject(g.players.all.zip(lightUsers).map { (p, user) =>
              p.color.name -> gameJsonView.player(p, user)
            })
          )
        ApiMoveStream.frames(
          game.id,
          delayMoves,
          () => proxyRepo.game(game.id).map(_.getOrElse(throw IllegalStateException("Game removed"))),
          metadata
        )

private object ApiMoveStream:
  // The root becomes visible on the third ply of a delayed game.
  def visibleIndex(plies: Int, delayed: Boolean) = if delayed then (plies - 3).max(-1) else plies
  def frames(id: GameId, delayMoves: Boolean, current: () => Fu[Game], metadata: (Game, Boolean) => JsObject)(
      using Executor
  ): Source[JsObject, ?] =
    val moves = MoveGameEvent.makeChan(id)
    val takebacks = BoardTakeback.makeChan(id)
    // Notifications invalidate the snapshot. Reading after subscription and coalescing
    // invalidations also covers a move or takeback racing the initial database lookups.
    Source
      .queue[Unit](1)
      .watchTermination(): (queue, done) =>
        val changes = Bus.subscribeFunDyn(moves, takebacks):
          case _: MoveGameEvent | _: BoardTakeback => queue.offer(()); ()
        val finishes = Bus.sub[FinishGame]:
          case FinishGame(g, _) if g.id == id => queue.offer(()); ()
        done.addEffectAnyway:
          Bus.unsubscribeDyn(changes, List(moves, takebacks))
          Bus.unsub[FinishGame](finishes)
        queue.offer(())
      .mapAsync(1)(_ => current())
      .takeWhile(!_.finishedOrAborted, inclusive = true)
      .statefulMapConcat: () =>
        var sent = Vector.empty[Xiangqi.Uci]
        var hasPosition = false
        var initialized = false
        (g: Game) =>
          val out = List.newBuilder[JsObject]
          if !initialized then
            initialized = true
            out += metadata(g, false)
          val visible =
            visibleIndex(g.xiangqi.moves.size, delayMoves && g.hasClock && g.playable)
          val next = g.xiangqi.moves.take(visible.max(0))
          val common = sent.iterator.zip(next.iterator).takeWhile((a, b) => a == b).size
          val clocks = for
            clk <- g.clock
            h <- g.clockHistory
          yield h.map(Vector(clk.config.initTime) ++ _)
          def frame(index: Int) =
            val state = g.xiangqi.states(index)
            val offset = g.startColor.fold(0, 1)
            val clock = for
              c <- clocks
              white <- c.white.lift((index + 1 - offset) >> 1)
              black <- c.black.lift((index + offset) >> 1)
            yield ByColor(white, black)
            val current = index == g.xiangqi.moves.size
            val times =
              (if current then g.clock.map(clk => ByColor(clk.remainingTime)) else None).orElse(clock)
            Json
              .obj("fen" -> state.fen, "check" -> state.check, "moveIndex" -> index)
              .add("lm" -> g.xiangqi.moves.lift(index - 1).map(_.value))
              .add("reveal" -> state.reveal)
              .add("mt" -> Option.when(current)(g.moveTimeRemaining).flatten.map(_.roundSeconds))
              .add("wc" -> times.map(_.white.roundSeconds))
              .add("bc" -> times.map(_.black.roundSeconds))
          if visible < 0 then
            if hasPosition then out += Json.obj("moveIndex" -> -1)
          else
            if !hasPosition || common < sent.size then out += frame(common)
            (common + 1 to visible).foreach(index => out += frame(index))
          hasPosition = visible >= 0
          sent = next
          if g.finishedOrAborted then out += metadata(g, true)
          out.result()
