package lila.lobby

import lila.core.game.RankedGame
import lila.core.pool.Blocking
import lila.core.rank.RankTrackId
import lila.core.socket.Sri

class RankedHookTest extends munit.FunSuite:
  private given Executor = scala.concurrent.ExecutionContext.global
  private val owner = LobbyUser(
    UserId("owner"),
    UserName("owner"),
    false,
    false,
    lila.rating.XiangqiRank.initialSnapshot,
    Blocking(Set.empty)
  )
  private val hook = Hook
    .make(
      Sri("browser"),
      chess.variant.Standard,
      RankedGame.xiangqiClock,
      Some(RankedGame.xiangqiMoveTime),
      TriColor.Random,
      None,
      None,
      Blocking(Set.empty)
    )
    .copy(user = Some(owner), rankTrack = Some(RankTrackId.xiangqi), requestId = Some("request-a"))

  test("rated offers never auto-pair with casual offers or another variant"):
    val opponent = hook.copy(user = Some(owner.copy(id = UserId("opponent"))))
    assert(hook.compatibleWith(opponent))
    assert(!hook.compatibleWith(opponent.copy(rankTrack = None)))
    assert(!hook.compatibleWith(opponent.copy(gameVariant = lila.xiangqi.GameVariant.Jieqi)))
    assert((hook.render \ "rankTrack").asOpt[String].contains("xiangqi"))

  test("ranked lobby joins enforce compatible ranks and human eligibility"):
    assert(hook.canMatchRank(owner))
    assert(!hook.canMatchRank(owner.copy(bot = true)))
    assert(!hook.canMatchRank(owner.copy(lame = true)))
    assert(!hook.canMatchRank(owner.copy(rank = owner.rank.copy(ordinal = 24))))
    assert(!hook.canMatchRank(owner.copy(rank = owner.rank.copy(policyVersion = 2))))

  test("a cancellation before HTTP creation rejects only that owner's exact request"):
    val requests = new HookRequests
    requests.cancel(hook.sri, owner.id, "request-a")
    assert(!requests.accepts(hook))
    assert(requests.accepts(hook.copy(requestId = Some("request-b"))))
    assert(requests.accepts(hook.copy(sri = Sri("another-browser"))))
    assert(requests.accepts(hook.copy(user = Some(owner.copy(id = UserId("someone-else"))))))
    assert(requests.accepts(hook.copy(requestId = None, rankTrack = None)))

  test("only the matching connection and account receive private offer identifiers"):
    val own = hook.renderFor(LobbySocket.Member(hook.sri, Some(owner)))
    assertEquals((own \ "sri").as[String], hook.sri.value)
    assertEquals((own \ "requestId").asOpt[String], hook.requestId)
    val guest = hook.copy(user = None)
    assert(guest.ownedBy(hook.sri, None))
    assert(!guest.ownedBy(hook.sri, Some(owner.id)))
    List(
      hook.render,
      guest.render,
      hook.renderFor(LobbySocket.Member(hook.sri, None)),
      hook.renderFor(LobbySocket.Member(Sri("different-tab"), Some(owner))),
      hook.renderFor(LobbySocket.Member(hook.sri, Some(owner.copy(id = UserId("other")))))
    ).foreach: publicOffer =>
      assertEquals((publicOffer \ "sri").as[String], "")
      assert((publicOffer \ "requestId").isEmpty)
