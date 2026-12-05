package lila.game

enum GameFilter:
  val name = toString
  case all, jieqi, banqi, minixiangqi, manchu, jungle, janggi, threeKingdoms, me, ranked, win, loss, draw,
    playing,
    bookmark,
    imported,
    search

object GameFilter:

  val list: NonEmptyList[GameFilter] =
    NonEmptyList.of(
      all,
      jieqi,
      banqi,
      minixiangqi,
      janggi,
      manchu,
      jungle,
      threeKingdoms,
      me,
      ranked,
      win,
      loss,
      draw,
      playing,
      bookmark,
      imported,
      search
    )

  def apply(name: String) =
    list.find(_.name == name) | list.head

case class GameFilterMenu(
    all: NonEmptyList[GameFilter],
    current: GameFilter
):
  def list = all.toList
