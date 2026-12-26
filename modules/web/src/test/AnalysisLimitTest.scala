package lila.web

import scala.concurrent.{ Await, ExecutionContext, Promise }
import lila.core.net.IpAddress

class AnalysisLimitTest extends munit.FunSuite:
  private given Executor = ExecutionContext.parasitic
  private given lila.core.config.RateLimit = lila.core.config.RateLimit.Yes
  private val ip = IpAddress.unchecked("192.0.2.1")
  private val other = IpAddress.unchecked("192.0.2.2")
  private val limited = fuccess(false)
  private val ok = fuccess(true)
  private def result(value: Fu[Boolean]) = Await.result(value, 2.seconds)

  test("interactive calls and cached examples share credits across routes and addresses are independent"):
    val limit = AnalysisLimit()
    (1 to 200).foreach: _ =>
      assert(limit.admit(ip))
      assert(limit.admit(ip) && result(limit.motifs(ip, true, limited)(ok)))
      assert(limit.admit(ip) && result(limit.notation(ip, true, limited)(ok)))
    assert(!limit.admit(ip))
    assert(limit.admit(other))

  test("charge extra for imports, book and motif computation before starting the work"):
    val limit = AnalysisLimit()
    (1 to 59).foreach: _ =>
      assert(limit.admit(ip) && result(limit.notation(ip, false, limited)(ok)))
    assert(limit.admit(ip) && result(limit.motifs(ip, false, limited)(ok)))
    (1 to 4).foreach: _ =>
      assert(limit.admit(ip) && result(limit.book(ip, limited)(ok)))
    assert(!limit.admit(ip))
    assert(!result(limit.notation(ip, false, limited)(fail("exhausted import ran"))))
    assert(!result(limit.book(ip, limited)(fail("exhausted lookup ran"))))

  test("book and import permits are independent and released on completion, failure and throw"):
    val limit = AnalysisLimit()
    val books = Vector.fill(8)(Promise[Boolean]())
    val imports = Vector.fill(6)(Promise[Boolean]())
    books.foreach(p => limit.book(ip, limited)(p.future))
    imports.foreach(p => limit.notation(ip, false, limited)(p.future))
    assert(!result(limit.book(ip, limited)(fail("excess book request ran"))))
    assert(!result(limit.notation(ip, true, limited)(fail("excess cached import ran"))))
    assert(result(limit.book(other, limited)(ok)))
    assert(result(limit.notation(other, false, limited)(ok)))
    books.head.success(true)
    imports.head.failure(new IllegalArgumentException("invalid notation"))
    intercept[IllegalStateException]:
      limit.book(ip, limited)(throw new IllegalStateException("unavailable"))
    assert(result(limit.book(ip, limited)(ok)))
    assert(result(limit.notation(ip, false, limited)(ok)))
    books.tail.foreach(_.success(true))
    imports.tail.foreach(_.success(true))
