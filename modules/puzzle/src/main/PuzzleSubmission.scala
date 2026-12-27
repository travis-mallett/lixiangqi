package lila.puzzle

import chess.Rated
import lila.core.net.Origin
import lila.puzzle.PuzzleForm.batch.Solution
import lila.xiangqi.{ Xiangqi, XiangqiRules }

object PuzzleSubmission:
  val credits = 400
  val window = 1.hour
  private val minimumInterval = 1500.millis
  private val burst = 3

  enum Client:
    case Web, Adult, Kids, Other
    def native = this == Adult || this == Kids

  // Both native login and AppAuth issue grants for the installed apps. A query parameter
  // alone never identifies a Kids submission.
  def client(origin: Option[Origin], kid: Boolean, kidScope: Boolean, wantsKids: Boolean): Client =
    origin.map(_.value) match
      case Some("org.lixiangqi.kids://") if kid && kidScope && wantsKids => Client.Kids
      case Some("org.lixiangqi.mobile://" | "com.lixiangqi.mobile://") if !kidScope => Client.Adult
      case _ => Client.Other

  private[puzzle] case class Decision(win: PuzzleWin, rated: Rated)

  private[puzzle] def judge(puzzle: Puzzle, sol: Solution, client: Client, single: Boolean): Decision =
    // Current native outboxes send one immutable attempt at a time. Older builds have no
    // attempt ID and Kids has no clock. Both share the server's account budget.
    val native = single && client.native
    val valid = sol.win.no || sol.line.forall: line =>
      puzzle.playback.solutions.contains(line.toVector) ||
        (client != Client.Kids && alternative(puzzle, line, sol.continuation))
    val win = PuzzleWin(valid && sol.win.yes)
    val timed = sol.elapsedMillis.exists(_ >= minimumInterval.toMillis)
    val credible =
      if client == Client.Kids && !native then false
      else if sol.win.no then client == Client.Web || native || (sol.line.isDefined && timed)
      else
        valid && (sol.line.isDefined || native) &&
        sol.moves.forall(_ > 0) && sol.elapsedMillis.forall(_ > 0) &&
        (native || timed || (client == Client.Web && sol.elapsedMillis.isDefined))
    Decision(win, Rated(sol.rated.yes && credible))

  // Charge a first rated answer once, in the same transaction as its rating. Short runs of
  // quick mates and queued uploads can arrive together. Later attempts remain retryable.
  case object TooSoon extends Exception with scala.util.control.NoStackTrace

  private[puzzle] def nextCredit(previous: Option[Instant], now: Instant): Instant =
    val interval = minimumInterval.toMillis
    val start = previous.filter(_.isAfter(now)).getOrElse(now)
    if start.isAfter(now.plusMillis((burst - 1) * interval)) then throw TooSoon
    start.plusMillis(interval)

  // Playback begins immediately after the setup ply. The solver budget is identical to
  // the interactive player. A browser search line is never counted as a played move.
  private def alternative(puzzle: Puzzle, line: List[String], continuation: Option[List[String]]): Boolean =
    val length = (puzzle.playback.solutions.head.size + 1) / 2
    val allowance = if puzzle.isMate && length == 2 then 4 else length * 3
    if line.isEmpty || (line.size + 1) / 2 > allowance then false
    else
      val start = puzzle.initialGame
      line
        .foldLeftM(start): (game, move) =>
          Xiangqi.Uci.from(move).flatMap(XiangqiRules.move(game, _)).flatMap(game.applyMove)
        .exists: played =>
          if played.state.ended then played.state.gameResult.winner.contains(start.state.turn)
          else
            puzzle.isTactic && line.size % 2 == 1 &&
            tacticReached(start.state, played, puzzle.solutionVariation.moves.last.state, continuation)

  private def tacticReached(
      start: Xiangqi.State,
      played: Xiangqi.Game,
      target: Xiangqi.State,
      continuation: Option[List[String]]
  ): Boolean =
    val end = played.state
    def position(state: Xiangqi.State) = state.fen.split(' ').take(2).toList
    if position(end) == position(target) then true
    else
      // These are the puzzle display values, including four and a half for a cannon.
      def value(piece: Xiangqi.Piece) =
        if piece.role == Xiangqi.Role.Cannon then 4.5 else piece.role.material.toDouble
      def material(board: Xiangqi.Board) = board.pieces.valuesIterator
        .map: piece =>
          if piece.side == start.turn then value(piece) else -value(piece)
        .sum
      val retained = for
        pv <- continuation.filter(_.nonEmpty)
        before <- Xiangqi.Fen.board(start.fen)
        goal <- Xiangqi.Fen.board(target.fen)
        required = material(goal)
        if required > material(before)
        board <- Xiangqi.Fen.board(end.fen)
        after = material(board)
        if after >= required
        // Independently check every immediate defense, including captures the supplied
        // variation omits. A cooperative reply cannot certify a temporary gain.
        if end.legalMoves.forall(move => board.pieceAt(move.dest).forall(p => after - value(p) >= required))
        moves <- pv.toVector.traverse(Xiangqi.Uci.from).toOption
        reply <- XiangqiRules.variation(played, moves).toOption
      yield reply.moves.forall: step =>
        (!step.state.ended || step.state.gameResult.winner.contains(start.turn)) &&
          Xiangqi.Fen.board(step.state.fen).exists(material(_) >= required)
      retained.contains(true)
