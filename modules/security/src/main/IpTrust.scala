package lila.security

import play.api.mvc.RequestHeader

import lila.common.HTTPRequest
import lila.core.net.IpAddress
import lila.core.security.{ Ip2ProxyApi, IsProxy }

final class IpTrust(proxyApi: Ip2ProxyApi, geoApi: GeoIP, firewallApi: Firewall)(using
    Executor,
    lila.core.config.RateLimit
):
  import IpTrust.*

  private[security] def isSuspicious(ip: IpAddress): Fu[Boolean] =
    if firewallApi.blocksIp(ip) then fuTrue
    else if geoApi.isSuspicious(ip) then fuTrue
    else proxyApi.ofIp(ip).dmap(_.yes)

  private[security] def isSuspicious(ipData: UserLogins.IPData): Fu[Boolean] =
    isSuspicious(ipData.ip.value)

  def ipData(ip: IpAddress): Fu[IpData] =
    proxyApi.ofIp(ip).dmap(IpData(_, geoApi.orUnknown(ip)))

  def reqData(req: RequestHeader)(using p: IsProxy): IpData =
    IpData(p, geoApi.orUnknown(HTTPRequest.ipAddress(req)))

  def isPubOrTor(req: RequestHeader): Fu[Boolean] = proxyApi.ofReq(req).dmap(isPubOrTor)

  private def isPubOrTor(proxy: IsProxy): Boolean = proxy == IsProxy.public || proxy == IsProxy.tor

  // Cover form binding and email requests in addition to the shared password budget.
  // Round up so a single request always costs at least one credit and a 1.5x network costs two.
  private lazy val mobileRequests = rateLimit(
    credits = 30,
    duration = 5.minutes,
    key = "mobile.auth.requests",
    strategy = _.defaultRateLimitStrategy.andThen(_.ceil),
    enforce = lila.core.config.RateLimit.Yes
  )

  def mobileAuth[A](registering: Boolean, forbidden: => Fu[A], limited: => Fu[A])(
      run: IsProxy ?=> Fu[A]
  )(using RequestHeader): Fu[A] =
    mobileRequests.withProxy(limited): proxy =>
      if registering && isPubOrTor(proxy) then forbidden else run(using proxy)

  final class rateLimit(
      credits: Int,
      duration: FiniteDuration,
      key: String,
      strategy: IpTrust.type => RateLimitStrategy = _.defaultRateLimitStrategy,
      enforce: lila.core.config.RateLimit = summon[lila.core.config.RateLimit]
  ):
    import lila.memo.RateLimit as RL
    private val limiter = RL[IpAddress](credits, duration, key)(using enforce)

    def apply[A](default: => Fu[A], cost: RL.Cost = 1, msg: => String = "")(
        op: => Fu[A]
    )(using req: RequestHeader)(using Executor): Fu[A] =
      withProxy(default, cost, msg, HTTPRequest.nginxWhitelist(req))(_ => op)

    private[IpTrust] def withProxy[A](
        default: => Fu[A],
        cost: RL.Cost = 1,
        msg: => String = "",
        whitelisted: Boolean = false
    )(op: IsProxy => Fu[A])(using req: RequestHeader)(using Executor): Fu[A] =
      val ip = HTTPRequest.ipAddress(req)
      for
        proxy <- proxyApi.ofReq(req)
        ipCostFactor = if whitelisted then 1 else strategy(IpTrust)(proxy)
        res <- limiter[Fu[A]](ip, default, scaledCost(cost, ipCostFactor), s"$msg proxy:$proxy")(op(proxy))
      yield res

  def passwordCost(req: RequestHeader): Fu[Int] =
    val factor = proxyMultiplier(if HTTPRequest.nginxWhitelist(req) then 1 else 2)
    proxyApi.ofReq(req).dmap(proxy => scaledCost(1, factor(proxy)))

  def throttle(base: MaxPerSecond)(using req: RequestHeader)(using Executor): Fu[MaxPerSecond] =
    if HTTPRequest.nginxWhitelist(req) then fuccess(base)
    else
      proxyApi
        .ofReq(req)
        .map(defaultThrottleStrategy)
        .map: div =>
          base.map(mps => (mps / div).toInt)

object IpTrust:

  case class IpData(proxy: IsProxy, location: Location)

  type RateLimitStrategy = IsProxy => Float

  private[security] def scaledCost(cost: Int, factor: Float): Int =
    if cost > 0 && factor > 0 then (cost * factor).toInt.atLeast(1) else 0

  // https://blog.ip2location.com/knowledge-base/what-are-the-proxy-types-supported-in-ip2proxy/
  val defaultRateLimitStrategy: RateLimitStrategy =
    case IsProxy.vpn => 3
    case IsProxy.privacy => 3
    case IsProxy.tor => 4
    case IsProxy.server => 1.5
    case IsProxy.enterprise => 1.5
    case IsProxy.public => 5
    case IsProxy.web => 3
    case IsProxy.search => 0.5
    case IsProxy.residential => 3
    case IsProxy.http1 => 2
    case _ => 1

  def proxyMultiplier(times: Float): RateLimitStrategy =
    case IsProxy.empty => 1
    case IsProxy.search => 0.5 // search factor is < 1 so don't multiply it
    case proxy => defaultRateLimitStrategy(proxy) * times

  def antiScraping(dch: Float, others: Float): RateLimitStrategy =
    case IsProxy.server => dch
    case IsProxy.http1 => dch
    case IsProxy.search => 0.5 // search factor is < 1 so don't multiply it
    case proxy => defaultRateLimitStrategy(proxy) * others

  type ThrottleStrategy = IsProxy => Float

  val defaultThrottleStrategy: ThrottleStrategy =
    case IsProxy.server => 1
    case IsProxy.enterprise => 1
    case IsProxy.search => 1
    case p => defaultRateLimitStrategy(p)
