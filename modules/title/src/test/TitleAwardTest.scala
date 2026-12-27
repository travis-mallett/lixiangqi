package lila.title

import lila.core.AccountTitle

class TitleAwardTest extends munit.FunSuite:
  test("reviewer awards IGM on an existing GM application"):
    val data = TitleRequest.FormData("Test Player", AccountTitle("GM"), None, None, false, false, None)
    val pending = TitleRequest.make(UserId("player"), data).pushStatus(TitleRequest.Status.pending(""))
    val decision = TitleForm.process.bind(Map("action" -> "approve", "award" -> "IGM")).get
    val approved = pending.reviewed(decision)
    assertEquals(approved.id, pending.id)
    assertEquals(approved.data, pending.data)
    assertEquals(approved.confirmedTitle.value, "IGM")
    assert(approved.approved)

  test("only directory titles can be awarded, and feedback needs no award"):
    assertEquals(availableTitles.map(_.value), lila.core.playerDirectory.PlayerTitle.acronyms)
    for code <- List("", "BOT", "LM", "WGM") do
      assert(TitleForm.process.bind(Map("action" -> "approve", "award" -> code)).hasErrors)
    assert(!TitleForm.process.bind(Map("action" -> "feedback", "text" -> "Please clarify")).hasErrors)

  test("historical approved requests keep their confirmed badge"):
    val legacy = AccountTitle.get("WGM").get
    val data = TitleRequest.FormData("Former Player", legacy, None, None, false, false, None)
    val archived = TitleRequest.make(UserId("former"), data).pushStatus(TitleRequest.Status.approved)
    assertEquals(archived.confirmedTitle, legacy)
    assert(!availableTitles.contains(legacy))

  test("a rejected application can be retried once after the waiting period"):
    import TitleRequest.Status
    val data = TitleRequest.FormData("Test Player", AccountTitle("GM"), None, None, false, false, None)
    val recent = TitleRequest.make(UserId("player"), data).pushStatus(Status.rejected)
    assertEquals(recent.tryAgain, None)
    val old = recent.copy(history =
      recent.history.copy(head = recent.history.head.copy(at = nowInstant.minusDays(15)))
    )
    assert(old.isRejectedButCanTryAgain)
    assertEquals(old.status, Status.rejected)
    val retried = old.tryAgain.get
    assertEquals(retried.status, Status.building)
    assertEquals(retried.history.tail, old.history.toList)
    assertEquals(retried.tryAgain, None)
