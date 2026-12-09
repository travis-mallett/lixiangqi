package lila.notify

import lila.core.notify.{ Allows as Mask, PrefEvent }

class TournamentReminderTest extends munit.FunSuite:
  import NotificationPref.*

  test("legacy masks gain the bell and keep their device preference"):
    assert(default.tournamentSoon.bell && default.tournamentSoon.push)
    for mask <- List(0, WEB, DEVICE, PUSH) do
      assertEquals(fromStorage(PrefEvent.tournamentSoon, Mask(mask)).value, mask | BELL)
      assertEquals(fromStorage(PrefEvent.gameEvent, Mask(mask)).value, mask)

  test("independent tournament choices survive saving and reloading"):
    for
      bell <- List(false, true)
      push <- List(false, true)
    do
      val choice = Allows.fromForm(bell, push)
      val stored = forStorage(default.copy(tournamentSoon = choice))
      assertEquals(fromStorage(PrefEvent.tournamentSoon, stored.tournamentSoon), choice)
