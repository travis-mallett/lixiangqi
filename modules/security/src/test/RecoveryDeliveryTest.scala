package lila.security

import scala.concurrent.{ Await, ExecutionContext }

import lila.core.config.RateLimit
import lila.core.net.IpAddress
import lila.core.user.{ Count, KidMode, Plan, UserEnabled }

class RecoveryDeliveryTest extends munit.FunSuite:
  private given Executor = ExecutionContext.parasitic
  private given RateLimit = RateLimit.Yes
  private val ip = IpAddress.unchecked("192.0.2.41")
  private val stored = EmailAddress("alice@example.org")
  private val alice = User(
    id = UserId("alice"),
    username = UserName("Alice"),
    count = Count(0, 0, 0, 0, 0),
    enabled = UserEnabled.Yes,
    roles = Nil,
    playTime = None,
    createdAt = java.time.Instant.EPOCH,
    seenAt = None,
    kid = KidMode.No,
    lang = None,
    plan = Plan(0, false, false, None),
    hasEmail = true
  )

  private def requests() = AccountRecovery.Requests("test.recovery", 20, 1.hour)
  private def await[A](value: Fu[A]): A = Await.result(value, 5.seconds)

  test("a hidden account delivery limit does not change the response or exhaust another account"):
    val recovery = requests()
    var delivered = List.empty[(UserId, EmailAddress)]
    def submit(address: EmailAddress, user: User, destination: EmailAddress) =
      await:
        recovery(address, ip, fuccess("limited"))(_.value)(fuccess(Some(user -> destination))): (u, to) =>
          delivered = (u.id -> to) :: delivered
          funit

    // Separate submitted addresses can resolve to the same account after an email change.
    for i <- 1 to 4 do
      val submitted = EmailAddress(s"address$i@example.org")
      assertEquals(submit(submitted, alice, stored), submitted.value)
    assertEquals(delivered, List.fill(3)(alice.id -> stored))
    val bob = alice.copy(id = UserId("bob"), username = UserName("Bob"))
    val other = EmailAddress("bob@example.org")
    assertEquals(submit(other, bob, other), other.value)
    assertEquals(delivered, (bob.id -> other) :: List.fill(3)(alice.id -> stored))

  test("lookup and transport failures keep the public response identical and consume the address quota"):
    val recovery = requests()
    var submissions = 0
    var sends = 0
    def submit(found: => Fu[Option[(User, EmailAddress)]]) =
      await:
        recovery(stored, ip, fuccess("limited"))(_.value) {
          submissions += 1
          found
        } { (_, _) =>
          sends += 1
          fufail[Unit]("delivery unavailable")
        }
    assertEquals(submit(fufail("lookup unavailable")), stored.value)
    assertEquals(submit(fuccess(None)), stored.value)
    assertEquals(submit(fuccess(Some(alice -> stored))), stored.value)
    assertEquals(submit(fuccess(Some(alice -> stored))), "limited")
    assertEquals(submissions, 3)
    assertEquals(sends, 1)
