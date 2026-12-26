package lila.web

import lila.common.LichessDay

final class RequestTimestampTest extends munit.FunSuite:

  test("timestamp filters preserve milliseconds in the supported range"):
    val first = LichessDay.genesis.toEpochMilli
    List(first, first + 1, 1742944123456L, nowInstant.plusYears(3).toEpochMilli).foreach: millis =>
      assertEquals(RequestGetter.timestamp(millis).toEpochMilli, millis)

  test("timestamp filters stay within calendar bounds at both Long extremes"):
    assertEquals(RequestGetter.timestamp(Long.MinValue), LichessDay.genesis)
    assertEquals(RequestGetter.timestamp(0), LichessDay.genesis)
    val last = RequestGetter.timestamp(Long.MaxValue)
    assert(last.isAfter(nowInstant.plusYears(19)))
    assert(!last.isAfter(nowInstant.plusYears(20)))
    assertEquals(RequestGetter.timestamp(last.toEpochMilli + 1), last)
