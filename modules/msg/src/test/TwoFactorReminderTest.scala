package lila.msg

import scala.concurrent.{ Future, Promise }

class TwoFactorReminderTest extends munit.FunSuite:
  given Executor = scala.concurrent.ExecutionContext.parasitic
  private val user = UserId("team-leader")

  test("settings can continue while the reminder is still pending"):
    val pending = Promise[Boolean]()
    val reminder = TwoFactorReminder(_ => pending.future, _ => fail("Unexpected reminder failure"))
    assertEquals(reminder(user), ())
    assert(!pending.isCompleted)
    pending.success(false)

  test("asynchronous failure is reported without failing the caller and can be retried"):
    val pending = Promise[Boolean]()
    val reported = Promise[Throwable]()
    val failure = RuntimeException("System message unavailable")
    var attempts = 0
    val reminder = TwoFactorReminder(
      _ =>
        attempts += 1
        if attempts == 1 then pending.future else Future.successful(false)
      ,
      error =>
        reported.success(error); ()
    )
    reminder(user)
    pending.failure(failure)
    reported.future.map: error =>
      assertEquals(error, failure)
      reminder(user)
      assertEquals(attempts, 2)

  test("synchronous failure is reported without failing the caller"):
    val failure = RuntimeException("Reminder lookup unavailable")
    var reported: Option[Throwable] = None
    val reminder = TwoFactorReminder(_ => throw failure, error => reported = Some(error))
    assertEquals(reminder(user), ())
    assertEquals(reported, Some(failure))
