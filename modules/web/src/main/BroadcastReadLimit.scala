package lila.web

import lila.core.net.IpAddress
import lila.memo.RateLimit

// A single budget for broadcast reads across the tour and round controllers.
final class BroadcastReadLimit(using Executor, lila.core.config.RateLimit):
  private val byIp = RateLimit[IpAddress](30, 1.minute, "broadcast.read.ip")
  private val byUser = RateLimit[UserId](120, 1.minute, "broadcast.read.user")

  def apply[A](ip: IpAddress, user: Option[UserId], limited: => A)(op: => A): A =
    user.fold(byIp(ip, limited)(op))(id => byUser(id, limited)(op))
