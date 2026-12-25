package lila.round

import org.apache.pekko.actor.*
import org.apache.pekko.stream.scaladsl.*

import lila.common.LilaStream
import lila.core.round.{ Abandon, NoStart, RoundBus }
import lila.db.dsl.*
import lila.game.GameExt.{ abandoned, firstMoveDeadlineMillis }
import lila.game.{ GameRepo, Query }
import lila.mon.extensions.*

/*
 * Cleans up unfinished games
 * and flagged games when no one is around
 */
final private class Titivate(
    roundApi: lila.core.round.RoundApi,
    gameRepo: GameRepo,
    chatApi: lila.chat.ChatApi
)(using org.apache.pekko.stream.Materializer)
    extends Actor:

  private type GameOrFail = Either[(GameId, Throwable), Game]

  object Run

  override def preStart(): Unit =
    scheduleNext()
    context.setReceiveTimeout(30.seconds)

  given Executor = context.system.dispatcher

  def scheduleNext(): Unit = context.system.scheduler.scheduleOnce(5.seconds, self, Run)

  def receive =
    case ReceiveTimeout =>
      val msg = "Titivate timed out!"
      logger.error(msg)
      throw new RuntimeException(msg)

    case Run =>
      val run = for
        total <- gameRepo.countSec(_.checkable)
        _ = lila.mon.round.titivate.total.record(total)
        done <- gameRepo
          .docCursor(Query.checkable)
          .documentSource(100)
          .via(gameRead)
          .via(gameFlow)
          .runWith(LilaStream.sinkCount)
        _ = lila.mon.round.titivate.game.record(done)
        old <- gameRepo.countSec(_.checkableOld)
      yield lila.mon.round.titivate.old.record(old)

      run
        .monSuccess(lila.mon.round.titivate.time)
        .logFailure(logger)
        .addEffectAnyway(scheduleNext())

  private lazy val logger = lila.log("round.titivate")

  private val gameRead = Flow[Bdoc].map: doc =>
    gameRepo.gameHandler
      .readDocument(doc)
      .fold[GameOrFail](
        err => Left(GameId(~doc.string("_id")) -> err),
        Right.apply
      )

  private val unplayedDays = 3
  private def unplayedDate = nowInstant.minusDays(unplayedDays)
  private def unplayed(g: Game) = !g.bothPlayersHaveMoved && g.createdAt.isBefore(unplayedDate)

  private val gameFlow: Flow[GameOrFail, Unit, ?] = Flow[GameOrFail].mapAsyncUnordered(8):

    case Left((id, err)) =>
      lila.mon.round.titivate.broken(err.getClass.getSimpleName).increment()
      logger.warn(s"Can't read game $id", err)
      gameRepo.unsetCheckAt(id)

    case Right(game) =>
      game match

        case game
            if game.finished || game.isPgnImport || (game.aborted && (game.rankedNoStart || game.bothPlayersHaveMoved)) =>
          gameRepo.unsetCheckAt(game.id)

        case game if game.outoftime(withGrace = true) =>
          fuccess:
            roundApi.tell(game.id, RoundBus.QuietFlagCheck)

        case game if game.firstMoveDeadlineMillis.isDefined =>
          val deadline = game.firstMoveDeadlineMillis.get
          if deadline <= nowMillis then fuccess(roundApi.tell(game.id, NoStart(deadline)))
          else gameRepo.setCheckAt(game, java.time.Instant.ofEpochMilli(deadline)).void

        case game if game.abandoned =>
          fuccess:
            roundApi.tell(game.id, Abandon)

        case game if unplayed(game) =>
          lila.common.Bus.pub(lila.core.round.DeleteUnplayed(game.id))
          chatApi.remove(game.id.into(ChatId))
          gameRepo.remove(game.id)

        case game =>
          game.clock match

            case Some(clock) =>
              game.moveTimeRemaining.flatMap(_ => game.effectiveClockRemaining(game.turnColor)) match
                case Some(remaining) =>
                  gameRepo
                    .setCheckAt(
                      game,
                      nowInstant.plusMillis((remaining + chess.Centis.ofSeconds(3)).millis)
                    )
                    .void
                case None if clock.isRunning =>
                  val minutes = clock.estimateTotalSeconds / 60
                  gameRepo.setCheckAt(game, nowInstant.plusMinutes(minutes)).void
                case None => gameRepo.setCheckAt(game, nowInstant.plusDays(unplayedDays)).void

            case None =>
              val days = game.daysPerTurn | lila.game.Game.abandonedDays
              gameRepo.setCheckAt(game, nowInstant.plusDays(days.value)).void
