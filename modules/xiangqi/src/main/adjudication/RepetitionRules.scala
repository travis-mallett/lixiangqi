package lila.xiangqi.adjudication

import lila.xiangqi.Xiangqi.*

/** Repetition and quiet-move adjudication for open-board variants. */
abstract class RepetitionRules extends AdjudicationPolicy:
  protected def repetitionReason = "repetition"
  protected def quietReason = "no-progress"

  def initial(state: State): State =
    if !state.ended && state.fen.split(' ')(4).toInt >= 100 then finish(state, None, quietReason)
    else state

  def afterMove(game: Game, move: MoveResult): State =
    val state = move.state
    if state.ended then state
    else
      val states = game.states :+ state
      def key(s: State) = s.fen.split(' ').take(2).mkString(" ")
      val repeated = states.indices.filter(i => key(states(i)) == key(state)).takeRight(3)
      if repeated.size == 3 then
        val cycle = states.drop(repeated.head + 1)
        val checking = Side.values.filter: side =>
          val turns = cycle.filter(_.turn == !side)
          turns.nonEmpty && turns.forall(_.check)
        val winner = if checking.length == 1 then Some(!checking.head) else None
        finish(state, winner, if winner.isDefined then "perpetual-check" else repetitionReason)
      else if state.fen.split(' ')(4).toInt >= 100 then finish(state, None, quietReason)
      else state

  private def finish(state: State, winner: Option[Side], reason: String): State =
    state.copy(
      legalMoves = Vector.empty,
      gameResult = winner.fold(Result.Draw)(_.fold(Result.RedWin, Result.BlackWin)),
      immediateEnd = Ending(true, 0),
      optionalEnd = Ending(false, 0),
      termination = Some(reason)
    )
