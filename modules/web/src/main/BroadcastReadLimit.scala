package lila.web

import lila.core.net.IpAddress
import lila.memo.RateLimit

// A single budget for broadcast reads across the tour and round controllers.
final class BroadcastReadLimit(using Executor, lila.core.config.RateLimit):
  private val byIp = RateLimit[IpAddress](30, 1.minute, "broadcast.read.ip")
  private val byUser = RateLimit[UserId](120, 1.minute, "broadcast.read.user")

  def apply[A](ip: IpAddress, user: Option[UserId], limited: => A, cost: Int = 1)(op: => A): A =
    user.fold(byIp(ip, limited, cost)(op))(id => byUser(id, limited, cost)(op))

  def search[A](ip: IpAddress, user: Option[UserId], page: Int, limited: => A)(op: => A): A =
    apply(ip, user, limited, cost = (page / 2).atLeast(1))(op)
