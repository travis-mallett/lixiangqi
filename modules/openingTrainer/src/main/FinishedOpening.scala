package lila.openingTrainer

/** Only finished, standard-start games belonging to this account reach the trainer. */
final case class FinishedOpening(id: String, opponent: String, side: String, moves: Vector[String]):
  private[openingTrainer] def departure(book: Repertoire): Option[Decision] =
    def follow(path: Trail, remaining: Vector[String]): Option[Decision] =
      remaining.headOption.flatMap: move =>
        val fen = Position.at(path)
        val saved = book.from.getOrElse(Position.key(fen), Vector.empty).filterNot(d => book.paused(d.id))
        val matching = saved.find(_.answer.move == move)
        val played = matching.fold(Position.play(fen, move))(_.answer)
        if Position.side(fen) == side && matching.isEmpty then Some(Decision(path, played))
        else follow(path :+ played, remaining.tail)
    Option.when(book.side == side)(()).flatMap(_ => follow(Vector.empty, moves.take(32)))
