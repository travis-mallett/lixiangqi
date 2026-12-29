package lila.challenge

import chess.{ Black, Centis, Clock, Ply, Rated }
import chess.format.Fen
import chess.variant.{ FromPosition, Standard }
import reactivemongo.api.bson.{ BSONDocument, BSONDocumentHandler }
import scalalib.model.Days

import lila.core.game.{ GameRule, MoveTimeLimit }
import lila.xiangqi.{ GameVariant, Xiangqi }
import lila.xiangqi.adjudication.Ruleset

class StoredChallengeTest extends munit.FunSuite:
  import BSONHandlers.given
  import Challenge.{ Challenger, TimeControl }

  private val codec = summon[BSONDocumentHandler[Challenge]]
  private val opening = "7/7/4k2/3p3/7/7/3K3 b - - 0 7"
  private def invitation = Challenge.make(
    gameId = GameId("minipost"),
    variant = FromPosition,
    gameVariant = GameVariant.MiniXiangqi,
    ruleset = Ruleset.MiniXiangqi,
    initialFen = Some[Fen.Full](Fen.Full(opening)),
    timeControl = TimeControl.Correspondence(Days(2)),
    rated = Rated.Yes,
    color = "black",
    challenger = Challenger.Anonymous("guest-seat"),
    destUser = None,
    rematchOf = Some(GameId("previous")),
    rules = Set(GameRule.noRematch, GameRule.noEarlyDraw)
  )

  private def reload(c: Challenge) = codec.readDocument(codec.writeTry(c).get).get

  test("a stored Mini correspondence rematch starts on the original black turn and keeps its restrictions"):
    val c = reload(invitation)
    assertEquals(c.rematchOf, Some(GameId("previous")))
    assertEquals(c.challenger, Challenger.Anonymous("guest-seat"))
    assertEquals(c.finalColor, Black)
    val game = ChallengeJoiner.createGame(c, None, None).fold(fail(_), identity)
    assertEquals(game.id, GameId("minipost"))
    assertEquals(game.nativeVariant, GameVariant.MiniXiangqi)
    assertEquals(game.xiangqi.ruleset, Ruleset.MiniXiangqi)
    assertEquals(game.xiangqi.initialFen, opening)
    assertEquals(game.startedAtPly, Ply(13))
    assertEquals(game.playedPlies, Ply.initial)
    assert(game.playableBy(Black))
    assert(game.position.legalMoves.contains(Xiangqi.Uci.unsafe("e5e6")))
    assertEquals(game.daysPerTurn, Some(Days(2)))
    assertEquals(game.clock, None)
    assertEquals(game.metadata.rules, Set(GameRule.noRematch, GameRule.noEarlyDraw))
    assert(!game.ranked)
    assertEquals(c.fullIdOf(game, Direction.Out), game.fullIdOf(Black))
    assertEquals(c.fullIdOf(game, Direction.In), game.fullIdOf(chess.White))

  test("a restricted open clock challenge keeps its seat order, phase limits and explicit rules"):
    val clock = Clock.Config(Clock.LimitSeconds(420), Clock.IncrementSeconds(3))
    val limit = MoveTimeLimit(45, Some(MoveTimeLimit.FirstPhase(4, 15)))
    val seats = UserId("alice") -> UserId("bob")
    val c = reload(
      Challenge.make(
        gameId = GameId("seatpair"),
        variant = Standard,
        gameVariant = GameVariant.Xiangqi,
        ruleset = Ruleset.Unrestricted,
        initialFen = None,
        timeControl = TimeControl.Clock(clock, Some(limit)),
        rated = Rated.No,
        color = "white",
        challenger = Challenger.Open,
        destUser = None,
        openToUserIds = Some(seats),
        rematchOf = None
      )
    )
    assert(c.challengerIsOpen)
    assertEquals(c.seenAt, None)
    val open = c.open.get
    assertEquals(open.userIds, Some(seats))
    def member(name: String) =
      import lila.core.user.*
      Some(
        Me(
          User(
            id = UserId(name),
            username = UserName(name),
            count = Count(0, 0, 0, 0, 0),
            enabled = UserEnabled.Yes,
            roles = Nil,
            playTime = None,
            createdAt = java.time.Instant.EPOCH,
            seenAt = None,
            kid = KidMode.No,
            lang = None,
            plan = Plan(0, false, false, None),
            hasEmail = true
          )
        )
      )
    assert(open.canJoin(using member("alice")))
    assert(!open.canJoin(using member("chen")))
    assert(!open.canJoin(using None))
    assertEquals(open.colorFor(Some(Black))(using member("alice")), Some(Challenge.ColorChoice.White))
    assertEquals(open.colorFor(Some(chess.White))(using member("bob")), Some(Challenge.ColorChoice.Black))
    assertEquals(open.colorFor(None)(using member("chen")), None)
    assertEquals(open.colorFor(Some(Black))(using None), None)
    val game = ChallengeJoiner.createGame(c, None, None).fold(fail(_), identity)
    assertEquals(game.xiangqi.ruleset, Ruleset.Unrestricted)
    assertEquals(game.daysPerTurn, None)
    assertEquals(game.clock.map(_.config), Some(clock))
    assertEquals(game.moveTimeLimit, Some(limit))
    assertEquals(game.currentMoveLimit, Some(Centis.ofSeconds(15)))

  test("a stale invitation cannot silently switch to a different board at acceptance"):
    val stored = codec.writeTry(invitation).get -- "gameVariant"
    val mismatched = codec.readDocument(stored ++ BSONDocument("gameVariant" -> "xiangqi")).get
    assert(ChallengeJoiner.createGame(mismatched, None, None).isLeft)
    assert(codec.readDocument(stored ++ BSONDocument("gameVariant" -> "unknown-board")).isFailure)
