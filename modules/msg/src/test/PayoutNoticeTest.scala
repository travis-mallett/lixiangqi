package lila.msg

import lila.core.msg.PayoutMessages

class PayoutNoticeTest extends munit.FunSuite:
  private val event = PayoutMessages(
    List(UserId("winner")),
    "Cannon Cup",
    Url("https://lixiangqi.com/tournament/event001"),
    java.time.Instant.parse("2026-08-31T23:00:00Z")
  )

  test("a blank payout portal cannot generate a prize request"):
    assertEquals(MsgPreset.payoutEligible(Url(""), event), None)
    assertEquals(MsgPreset.payoutEligible(Url("   "), event), None)

  test("configured notices name the event, portal and six-month deadline"):
    val portal = "https://example.org/claim"
    val text = MsgPreset.payoutEligible(Url(portal), event).get.text
    assert(text.contains(event.tourName))
    assert(text.contains(event.tourUrl.value))
    assert(text.contains(portal))
    assert(text.contains("2027-02-28"))
    assert(!text.contains("Lichess"))
