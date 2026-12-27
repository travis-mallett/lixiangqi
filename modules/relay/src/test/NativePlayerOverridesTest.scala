package lila.relay

import lila.core.playerDirectory.{ Federation, PlayerId }
import chess.format.pgn.{ Tags, Tag }
import lila.study.StudyPgnTags

class NativePlayerOverridesTest extends munit.FunSuite:
  given Federation.Guess = value => Some(Federation.Id(value))

  test("native Unicode overrides preserve explicit ratings and namespaced identity"):
    val overrides = RelayPlayersTextarea("许银川 / wxf:IGM0012 / IGM / 2600 / Xu Yinchuan / CHN")
    assert(overrides.validation.isRight)
    val (tags, ambiguous) = overrides.parse.update(Tags(List(Tag("Red", "许银川"))))
    assertEquals(StudyPgnTags.playerIds(tags).red, PlayerId.parse("wxf:IGM0012"))
    assertEquals(tags("RedElo"), Some("2600"))
    assertEquals(tags("Red"), Some("Xu Yinchuan"))
    assertEquals(ambiguous, Nil)

  test("invalid fields and resource excesses are explicit errors"):
    List("Name / 123456", "Name / wxf:IGM0012 / WGM", "Name / / / invalid", "Name\nName")
      .foreach(text => assert(RelayPlayersTextarea(text).validation.isLeft))
    assert(RelayPlayersTextarea((1 to 1001).map(n => s"Player$n").mkString("\n")).validation.isLeft)

  test("native lookup opt-out is a named property, not a fake player identifier"):
    val (tags, _) = RelayPlayersTextarea("Club Player / - / / 1900").parse
      .update(Tags(List(Tag("Red", "Club Player"))))
    assertEquals(tags("RedDirectoryLookup"), Some("none"))
    assertEquals(StudyPgnTags.playerIds(tags).red, None)

  test("a slash inside a source name does not shift the native override fields"):
    val source = "Ravi A/L Mani"
    val overrides = RelayPlayersTextarea(s"$source / wxf:IGM0012 / IGM / 2400 / Ravi / MAS")
    val (tags, _) = overrides.parse.update(Tags(List(Tag("Red", source))))
    assertEquals(tags("Red"), Some("Ravi"))
    assertEquals(tags("RedTitle"), Some("IGM"))
    assertEquals(tags("RedCountry"), Some("MAS"))
    assertEquals(tags("RedElo"), Some("2400"))
    assertEquals(StudyPgnTags.playerIds(tags).red, PlayerId.parse("wxf:IGM0012"))
    assert(RelayPlayersTextarea(s"$source / 123456 / IGM").validation.isLeft)
    assert(RelayPlayersTextarea(s"$source / - / / 4100").validation.isLeft)
    assert(RelayPlayersTextarea("/ Missing / - / / 1800").validation.isLeft)

  test("compact native overrides can still have spaced delimiters between later fields"):
    for id <- List("", "-") do
      val (tags, _) =
        RelayPlayersTextarea(s"Local/$id / / 1900").parse.update(Tags(List(Tag("Red", "Local"))))
      assertEquals(tags("RedDirectoryLookup"), Option.when(id == "-")("none"))
      assertEquals(tags("RedElo"), Some("1900"))
    val (tags, _) = RelayPlayersTextarea("Local/wxf:IGM0012 / IGM / 2400").parse
      .update(Tags(List(Tag("Red", "Local"))))
    assertEquals(StudyPgnTags.playerIds(tags).red, PlayerId.parse("wxf:IGM0012"))
    assertEquals(tags("RedElo"), Some("2400"))
