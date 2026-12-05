package lila.openingTrainer

private[openingTrainer] case class Fill(
    pending: Vector[Trail],
    drafts: Vector[Trail],
    visited: Set[String],
    processed: Int,
    running: Boolean = false
)

private[openingTrainer] object Autofill:
  // Highest encounter probability first. A batch is also a durable pause/resume point.
  // Manual answers always take precedence over the most frequent master move.
  def batch(book: Repertoire, initial: Fill, lookup: Lookup)(using Executor): Fu[Fill] =
    def visit(fill: Fill, remaining: Int): Fu[Fill] =
      if remaining == 0 || fill.pending.isEmpty then fuccess(fill)
      else
        val path = fill.pending.head
        val fen = Position.at(path)
        val key = Position.key(fen)
        val advanced = fill.copy(pending = fill.pending.tail)
        if fill.visited(key) || path.size >= 64 then visit(advanced, remaining - 1)
        else
          val chance = book.chance(path)
          val saved = book.from.getOrElse(key, Vector.empty).filterNot(d => book.paused(d.id))
          val own = Position.side(fen) == book.side
          lookup(fen).flatMap: counts =>
            val choices =
              if own && saved.nonEmpty then saved.map(_.answer.copy(frequency = 1d / saved.size))
              else if own then
                counts.moves
                  .find((m, _) => !book.paused(key + ":" + m))
                  .toVector
                  .map((m, _) => Position.play(fen, m))
              else
                counts.moves.collect {
                  case (m, n)
                      if !book.excluded(key + ":" + m) && chance * n / counts.total >= 1d / book.goal =>
                    Position.play(fen, m).copy(frequency = n.toDouble / counts.total)
                }
            val next = choices.map(p => path :+ p)
            val drafts = if own && saved.isEmpty then
              next.foldLeft(fill.drafts)((lines, p) =>
                lines.filterNot(old => p.map(_.move).startsWith(old.map(_.move))) :+ p
              )
            else fill.drafts
            val ordered = (advanced.pending ++ next).sortBy(p => -p.map(_.frequency).product)
            visit(
              Fill(ordered, drafts, fill.visited + key, fill.processed + 1, ordered.nonEmpty),
              remaining - 1
            )
    visit(initial, 16)
