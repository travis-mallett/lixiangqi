package lila.lobby

import lila.core.socket.Sri

/** Cancellation may reach the actor before an in-flight HTTP creation request. */
private[lobby] final class HookRequests(using Executor):
  private val cancelled = scalalib.cache.ExpireSetMemo[String](5.minutes)
  private def key(sri: Sri, user: UserId, request: String) = s"${sri.value}:${user.value}:$request"

  def cancel(sri: Sri, user: UserId, request: String): Unit = cancelled.put(key(sri, user, request))

  def accepts(hook: Hook): Boolean = !(for
    request <- hook.requestId
    user <- hook.userId
  yield cancelled.get(key(hook.sri, user, request))).getOrElse(false)
