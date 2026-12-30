package lila.notify

import scala.concurrent.{ Await, ExecutionContext, Promise }

import lila.core.socket.IsOnline

class BellWritesTest extends munit.FunSuite:
  test("one bulk insert increments every recipient exactly once across bounded groups without loading pages"):
    given Executor = ExecutionContext.global
    val users = (1 to 513).map(i => UserId(s"bulk$i")).toSet
    val invalidations = List.newBuilder[UserId]
    val increments = List.newBuilder[Set[UserId]]
    val previews = new java.util.concurrent.atomic.AtomicInteger
    def invalidate(user: UserId): Unit =
      invalidations += user
      ()
    val writes = new BellWrites(
      invalidate,
      IsOnline(_ => true),
      _ =>
        previews.incrementAndGet()
        Future.failed(new IllegalStateException("unexpected notification page"))
    )
    val committed = Promise[Unit]()
    var inserts = 0
    def insert(): Funit =
      inserts += 1
      committed.future
    val sent = writes(users, reading = false)(insert()): (recipients, _) =>
      increments += recipients
      ()
    assertEquals(inserts, 1)
    assert(!sent.isCompleted)
    committed.success(())
    Await.result(sent, 5.seconds)

    assertEquals(inserts, 1)
    val groups = increments.result()
    assertEquals(groups.map(_.size).sorted, List(1, 256, 256))
    assertEquals(groups.flatten.toSet, users)
    assertEquals(groups.flatten.size, users.size)
    val invalidated = invalidations.result()
    assertEquals(invalidated.toSet, users)
    assertEquals(invalidated.size, users.size)
    assertEquals(previews.get(), 0)
