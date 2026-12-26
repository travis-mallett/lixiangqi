package lila.security

import lila.core.security.IsProxy

class IpTrustTest extends munit.FunSuite:
  test("discounting a charged lookup cannot make it free"):
    val discount = IpTrust.antiScraping(5, 1)(IsProxy.search)
    assertEquals(IpTrust.scaledCost(1, discount), 1)
    assertEquals(IpTrust.scaledCost(5, discount), 2)
    assertEquals(IpTrust.scaledCost(2, 3), 6)
    assertEquals(IpTrust.scaledCost(0, 3), 0)
    assertEquals(IpTrust.scaledCost(2, 0), 0)
