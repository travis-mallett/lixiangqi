package lila.clas

import lila.core.net.IpAddress
import lila.memo.RateLimit

final class ClasLoginLimit(using lila.core.config.RateLimit)(using Executor):
  private val total = RateLimit[IpAddress](150, 1.hour, "clas.login")
  private val failures = RateLimit[IpAddress](15, 15.minutes, "clas.login.failed")

  def apply[A](ip: IpAddress, limited: => Fu[A])(op: RateLimit.Charge => Fu[A]): Fu[A] =
    total(ip, limited):
      // chargeable pre-charges attempts. Only a rejected code spends a failure credit.
      if failures.isLimited(ip).isDefined then limited
      else
        def reject(): Unit =
          failures.hit(ip)
          ()
        op(reject)
