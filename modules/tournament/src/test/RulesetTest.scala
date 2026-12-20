package lila.tournament

import chess.{ Clock, Rated }
import lila.core.tournament.Status
import lila.xiangqi.adjudication.Ruleset

class RulesetTest extends munit.FunSuite:
  private def tournament = Tournament(
    id = TourId("rules001"),
    name = "Rules test",
    status = Status.created,
    clock = Clock.Config(Clock.LimitSeconds(300), Clock.IncrementSeconds(0)),
    minutes = 45,
    variant = chess.variant.Standard,
    position = None,
    rated = Rated.No,
    conditions = TournamentCondition.All.empty,
    schedule = None,
    nbPlayers = 0,
    createdAt = nowInstant,
    createdBy = UserId.lichess,
    startsAt = nowInstant.plusMinutes(10)
  )

  test("organizer choices preserve raw values, fractional clocks and existing custom durations"):
    given lila.core.i18n.Translate = lila.core.i18n.TranslatorStub.toDefault
    val clock = lila.gathering.GatheringClock
    val choices = clock.timeChoices.toMap
    assertEquals(choices.keySet, clock.times.toSet)
    assertEquals(choices(0.25), "nbSeconds")
    assertEquals(choices(1.5), "nbSeconds")
    assertEquals(choices(1d), "nbMinutes")
    val time = lila.common.Form.numberInDouble(clock.times)
    assertEquals(time.bind(Map("" -> "0.25")), Right(0.25))
    assertEquals(time.bind(Map("" -> "0.3")).left.toOption.get.head.message, "validation:mustBeOneOf")
    val ages = lila.gathering.ConditionForm
    assertEquals(ages.accountAgeChoices.toMap.apply("1095"), "nbYears")
    assert(ages.accountAge.bind(Map("" -> "1095")).isRight)
    assert(ages.accountAge.bind(Map("" -> "1096")).isLeft)
    assertEquals(TournamentForm.minuteValues(Some(tournament)), TournamentForm.minutes)
    assertEquals(
      TournamentForm.minuteValues(Some(tournament.copy(minutes = 47))),
      TournamentForm.minutes :+ 47
    )

  test("tournaments default to Tiantian and freeze selection before play"):
    val tour = tournament
    assertEquals(tour.ruleset, Ruleset.Tiantian)
    val setup = TournamentForm().fillFromTour(tour).copy(ruleset = Some(Ruleset.Unrestricted.key))
    assertEquals(setup.updateAll(tour).ruleset, Ruleset.Unrestricted)
    assertEquals(setup.updatePresent(tour).ruleset, Ruleset.Unrestricted)
    assertEquals(setup.updateAll(tour.copy(nbPlayers = 1)).ruleset, Ruleset.Tiantian)
    assertEquals(setup.updatePresent(tour.copy(status = Status.started)).ruleset, Ruleset.Tiantian)

  test("tournament policy survives storage and old started events retain historical rules"):
    val handler = BSONHandlers.tourHandler
    val doc = handler.writeTry(tournament.copy(ruleset = Ruleset.Unrestricted)).get
    assertEquals(handler.readDocument(doc).get.ruleset, Ruleset.Unrestricted)
    val oldCreated = handler.writeTry(tournament).get -- "ruleset"
    assertEquals(handler.readDocument(oldCreated).get.ruleset, Ruleset.Tiantian)
    val oldStarted = handler.writeTry(tournament.copy(status = Status.started)).get -- "ruleset"
    assertEquals(handler.readDocument(oldStarted).get.ruleset, Ruleset.Unrestricted)

  test("native organizer full-form edits clear optional fields and preserve an active clock"):
    val original = tournament.copy(password = Some("invite"), description = Some("Previous description"))
    val setup = TournamentForm()
      .fillFromTour(original)
      .copy(
        password = None,
        description = None,
        clockTime = 10,
        hasChat = Some(false),
        berserkable = Some(false),
        streakable = Some(false)
      )
    val updated = setup.updateAll(original)
    assertEquals(updated.password, None)
    assertEquals(updated.description, None)
    assertEquals(updated.clock.limitSeconds.value, 600)
    assert(!updated.hasChat)
    assert(!updated.berserkable)
    assert(!updated.streakable)
    assertEquals(setup.updateAll(original.copy(status = Status.started)).clock, original.clock)
