package lila.recap

import play.api.libs.json.*

import lila.common.LilaFuture.delay
import lila.core.lilaism.LilaException
import lila.recap.Recap.Availability

final class RecapApi(
    repo: RecapRepo,
    recapJson: RecapJson,
    queue: ParallelMongoQueue[UserId]
)(using Executor, Scheduler):

  export repo.get

  def availability[C: Writes](user: User)(getCosts: => Fu[C]): Fu[Availability] =
    import Availability.*
    get(user.id)
      .flatMap:
        case Some(recap) => recapJson(recap, user).map(Available(_))
        case None => for _ <- queue.enqueue(user.id) yield Queued(recapJson(user))
      .flatMap(addCosts(getCosts))

  def addCosts[C: Writes](getCosts: => Fu[C])(av: Availability): Fu[Availability] = av match
    case Availability.Available(data) =>
      getCosts.map: costs =>
        Availability.Available(data.add("costs" -> costs.some))
    case av => fuccess(av)

  // The controller already checked availability. Wait before querying the queue again.
  def awaiter[C: Writes](user: User, remaining: Int = 60)(getCosts: => Fu[C]): Fu[JsObject] =
    delay(2.seconds)(availability(user)(getCosts)).flatMap:
      case Availability.Available(data) => fuccess(data)
      case Availability.Queued(_) if remaining > 1 => awaiter(user, remaining - 1)(getCosts)
      case Availability.Queued(_) => fufail(LilaException(s"Recap awaiter timeout for ${user.id}"))
