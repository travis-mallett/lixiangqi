package lila.challenge

import lila.core.i18n.I18nKey
import lila.xiangqi.GameVariant

class ChallengeSeatTest extends munit.FunSuite:
  import Challenge.ColorChoice.*

  test("Banqi invitations describe play order until the first reveal"):
    assertEquals(White.label(GameVariant.Banqi), I18nKey.site.banqiYouPlayFirst)
    assertEquals(Black.label(GameVariant.Banqi), I18nKey.site.banqiYouPlaySecond)
    assertEquals(Random.label(GameVariant.Banqi), I18nKey.site.banqiRandomSeat)

  test("the invitation shows the viewer's seat and keeps random order undisclosed"):
    assertEquals(White.forDirection(Direction.Out), White)
    assertEquals(White.forDirection(Direction.In), Black)
    assertEquals(Black.forDirection(Direction.Out), Black)
    assertEquals(Black.forDirection(Direction.In), White)
    assertEquals(Random.forDirection(Direction.In), Random)
    assertEquals(Random.forDirection(Direction.Out), Random)

  test("ordinary invitations retain the selected side"):
    assertEquals(White.label(GameVariant.Xiangqi), I18nKey.site.white)
    assertEquals(Black.label(GameVariant.Xiangqi), I18nKey.site.black)
    assertEquals(White.label(GameVariant.Janggi), I18nKey.site.janggiCho)
    assertEquals(Black.label(GameVariant.Janggi), I18nKey.site.janggiHan)
