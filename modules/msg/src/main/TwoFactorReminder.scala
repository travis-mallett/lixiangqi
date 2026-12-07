package lila.msg

import scala.util.control.NonFatal

/** An advisory reminder must never delay or fail the team settings page. Failures remain retryable because
  * recovery happens outside the reminder's success cache.
  */
private[msg] final class TwoFactorReminder(load: UserId => Fu[Boolean], onFailure: Throwable => Unit)(using
    Executor
):
  def apply(userId: UserId): Unit =
    try load(userId).failed.foreach(onFailure)
    catch case NonFatal(error) => onFailure(error)
