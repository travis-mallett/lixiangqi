package lila.threeKingdoms

import play.api.libs.json.*
import lila.db.dsl.*

/** Explicit player plans, separate from the private analysis tree. No engine work. */
final class ConditionalMoves(coll: Coll)(using Executor):
  import ConditionalMoves.*
  private def key(game: GameId, user: UserId) = s"${game.value}:${user.value}"

  def available(game: KingdomGame): Boolean =
    !game.position.finished && !game.clock.config.realTime

  def snapshot(game: KingdomGame, user: UserId): Fu[(Long, Lines)] =
    if !available(game) then fuccess(0L -> Nil)
    else
      coll
        .one($id(key(game.id, user)))
        .map: doc =>
          val version = doc.flatMap(_.getAsOpt[Long]("version")).getOrElse(0L)
          val lines = doc
            .flatMap(_.getAsOpt[String]("data"))
            .flatMap(s => Json.parse(s).asOpt[Plan])
            .fold(List.empty[List[Step]]): plan =>
              remaining(plan, game.events.map(e => Step(e.action, e.actor.color)).toList)
          version -> lines

  def load(game: KingdomGame, user: UserId): Fu[Lines] = snapshot(game, user).map(_._2)

  def save(game: KingdomGame, user: UserId, lines: Lines, expected: Long): Fu[Long] =
    if !available(game) || lines.size > 30 || lines.exists(line =>
        line.isEmpty || line.size > 30 || line.exists(step =>
          Move.parse(step.action).isEmpty || !Set("red", "green", "black").contains(step.actor)
        )
      )
    then fufail(InvalidLine)
    else
      val plan = Plan(game.events.map(e => Step(e.action, e.actor.color)).toList, lines)
      val version = nowMillis.max(expected + 1)
      val selector = $id(
        key(game.id, user)
      ) ++ (if expected == 0 then $doc("version" -> $exists(false)) else $doc("version" -> expected))
      coll.update
        .one(
          selector,
          $set("data" -> Json.stringify(Json.toJson(plan)), "version" -> version),
          upsert = expected == 0
        )
        .flatMap(result => if result.n > 0 then fuccess(version) else fufail(StalePlan))
        .recoverWith:
          case error: reactivemongo.api.commands.WriteResult if lila.db.isDuplicateKey(error) =>
            fufail(StalePlan)

  def clear(game: KingdomGame): Funit =
    coll.delete.one($inIds(game.userIds.map(key(game.id, _)))).void

object ConditionalMoves:
  case object StalePlan extends lila.core.lilaism.LilaException:
    val message = "Stale conditional plan"
  case object InvalidLine extends lila.core.lilaism.LilaException:
    val message = "Invalid conditional line"

  case class Step(action: String, actor: String)
  type Lines = List[List[Step]]
  case class Plan(recorded: List[Step], lines: Lines)
  given OFormat[Step] = Json.format[Step]
  given OFormat[Plan] = Json.format[Plan]

  def remaining(plan: Plan, actual: List[Step]): Lines =
    if !actual.startsWith(plan.recorded) then Nil
    else
      val played = actual.drop(plan.recorded.size)
      plan.lines.filter(_.startsWith(played)).map(_.drop(played.size)).filter(_.nonEmpty)
