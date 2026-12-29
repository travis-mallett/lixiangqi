package lila.openingTrainer

// Only the request that submitted the move gets a board effect. A refresh, a
// second device and an unrelated action must never replay an old verdict.
private[openingTrainer] enum MoveOutcome:
  case accepted, retry, incorrect

private[openingTrainer] case class TrainerResult(workbook: Workbook, outcome: Option[MoveOutcome] = None)

// The view and the grader must agree on which answers the player can give.
private[openingTrainer] final class Review(w: Workbook):
  val session = w.session.get
  val expected = w.byId(session.queue.head)
  val demonstration = !session.tutorial && !w.memory.contains(expected.id) && !session.shown(expected.id)
  val retry = session.graded(expected.id)
  val focused = session.focused(expected.id)
  val locked = demonstration || retry || focused || session.assist > 0

  // Older saved global sessions only recorded the active book. Their next
  // question can still belong to a different repertoire.
  private val books =
    if w.reviewBooks.exists(_.cards.exists(_.id == expected.id)) then w.reviewBooks
    else w.books.filter(_.cards.exists(_.id == expected.id))
  val replies =
    books.iterator.flatMap(_.cards).filter(_.position == expected.position).distinctBy(_.id).toVector
  val played = replies.filter(d => session.graded(d.id))
  def terminal = !books.exists(_.from.contains(Position.key(expected.answer.fen)))
  def hasNotes = books.exists(_.notes.contains(expected.position))

  // A recommended slot covers one position. Exhaustive sessions keep every
  // unplayed question, even when a later reply was recalled out of order.
  def credited(card: Decision, good: Boolean): Session =
    val first = !session.graded(card.id)
    val replace = session.onePerPosition && card.id != expected.id
    val selected =
      if replace then session.selected.map(id => if id == expected.id then card.id else id)
      else if session.selected.contains(card.id) then session.selected
      else session.selected :+ card.id
    val pending =
      if replace || card.id == expected.id then session.queue.tail else session.queue.filterNot(_ == card.id)
    val ordered =
      if replies.size == 1 || pending.size < 2 then pending
      else
        val prefix = (card.path :+ card.answer).map(_.move)
        val (line, rest) = pending.partition: id =>
          val path = w.byId(id).path
          path.size >= prefix.size && prefix.indices.forall(i => path(i).move == prefix(i))
        line ++ rest
    session.copy(
      selected = selected,
      queue = if first && !good then ordered :+ card.id else ordered,
      graded = session.graded + card.id,
      missed = if good then session.missed else session.missed + card.id,
      assist = 0,
      feedback = "",
      lastAnswer = card.id,
      lastAssisted = !good || !first
    )
