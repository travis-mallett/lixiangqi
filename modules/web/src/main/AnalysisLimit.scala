package lila.web

import lila.core.net.IpAddress
import lila.memo.RateLimit

/** All analysis routes share the address budget, including requests rejected by the JSON parser. Reserve
  * extra credits only when the client needs a new computation. Separate limits keep slow book lookups from
  * blocking notation imports.
  */
final class AnalysisLimit(using Executor, lila.core.config.RateLimit):
  private val requests = RateLimit[IpAddress](600, 1.minute, "analysis.ip", log = false)
  private val books = FutureConcurrencyLimit[IpAddress]("analysis.book", 1.minute, maxConcurrency = 8)
  private val imports = FutureConcurrencyLimit[IpAddress]("analysis.import", 1.minute, maxConcurrency = 6)

  def admit(ip: IpAddress): Boolean = requests(ip, false)(true)

  def book[A](ip: IpAddress, limited: => Fu[A])(run: => Fu[A]): Fu[A] =
    requests(ip, limited, cost = 1):
      books(ip, limited)(run)

  def notation[A](ip: IpAddress, cached: Boolean, limited: => Fu[A])(run: => Fu[A]): Fu[A] =
    requests(ip, limited, cost = if cached then 0 else 9):
      imports(ip, limited)(run)

  def motifs[A](ip: IpAddress, cached: Boolean, limited: => Fu[A])(run: => Fu[A]): Fu[A] =
    requests(ip, limited, cost = if cached then 0 else 1)(run)
