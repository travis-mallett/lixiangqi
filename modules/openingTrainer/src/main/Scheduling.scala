package lila.openingTrainer

import scala.math.*

private[openingTrainer] case class Memory(
    stability: Double,
    difficulty: Double,
    last: Long,
    due: Long,
    reviews: Int,
    lapses: Int
):
  def mastery: Double = (log1p((due - last).toDouble / Scheduling.day) / log1p(100)).min(1)
  def retrievability(now: Long): Double =
    pow(1 + 19d / 81 * ((now - last).max(0).toDouble / Scheduling.day) / stability, -0.5)

// FSRS-5 published defaults, 90% retention. Learning/relearning starts with a one-day step.
// Only the first recall of a card in a session changes its long-term schedule.
private[openingTrainer] object Scheduling:
  val day = 86400000L
  private def initialDifficulty(grade: Int) = 7.1949 - exp(0.5345 * (grade - 1)) + 1
  def review(old: Option[Memory], success: Boolean, now: Long): Memory =
    val grade = if success then 3 else 1
    val (s, d) = old match
      case None => (if success then 3.173 else 0.40255, initialDifficulty(grade))
      case Some(m) =>
        val r = m.retrievability(now)
        val stability =
          if now - m.last < day then m.stability * exp(0.51655 * (grade - 3 + 0.6621))
          else if success then
            m.stability * (1 + exp(1.54575) * (11 - m.difficulty) * pow(m.stability, -0.1192) * expm1(
              1.01925 * (1 - r)
            ))
          else
            m.stability.min(
              1.9395 * pow(m.difficulty, -0.11) * (pow(m.stability + 1, 0.29605) - 1) * exp(2.2698 * (1 - r))
            )
        val difficulty = m.difficulty - 1.4604 * (grade - 3) * (10 - m.difficulty) / 9
        (stability, 0.0046 * initialDifficulty(4) + 0.9954 * difficulty)
    val interval = if !success then 1L else s.round.max(1).min(36500)
    Memory(
      s.max(0.01),
      d.max(1).min(10),
      now,
      now + interval * day,
      old.fold(1)(_.reviews + 1),
      old.fold(0)(_.lapses) + (if success then 0 else 1)
    )

  def remaining(w: Workbook, now: Long): Int =
    val today = Math.floorDiv(now, day)
    (w.dailyGoal - w.memory.values.count(m => Math.floorDiv(m.last, day) == today)).max(0)

  def streak(w: Workbook, now: Long): Int =
    val today = Math.floorDiv(now, day)
    val last = if w.practiceDays(today) then today else today - 1
    Iterator.iterate(last)(_ - 1).takeWhile(w.practiceDays).size

  def onePerPosition(mode: String) = mode == "daily" || mode == "early"

  def pick(w: Workbook, candidates: Vector[Decision], mode: String, now: Long): Vector[String] =
    val sorted = candidates
      .distinctBy(_.id)
      .filter: card =>
        val m = w.memory.get(card.id)
        mode match
          case "weak" => m.exists(_.lapses > 0)
          case "all" | "line" | "early" => true
          case _ => m.forall(_.due <= now)
      .sortBy: card =>
        val m = w.memory.get(card.id)
        (
          if mode == "weak" then -m.fold(0)(_.lapses) else 0,
          -(1 - m.fold(0d)(_.retrievability(now))) * card.path.map(_.frequency).product.max(0.001),
          card.path.size
        )
    val chosen = if onePerPosition(mode) then
      sorted.distinctBy(_.position).take(if mode == "daily" then remaining(w, now) else w.dailyGoal)
    else sorted
    val ids = chosen.map(_.id).toSet
    candidates.filter(c => ids(c.id)).distinctBy(_.id).map(_.id)
