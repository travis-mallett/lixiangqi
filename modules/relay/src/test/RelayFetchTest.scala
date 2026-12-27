package lila.relay

import chess.format.pgn.PgnStr
import chess.TournamentClock
import chess.Clock.*
import play.api.Mode
import lila.core.config.NetDomain
import lila.core.lilaism.LilaInvalid
import lila.core.study.Visibility
import lila.relay.RelayRound.Sync
import lila.relay.RelayRoundForm.{ cleanUrl, validateUpstreamUrl }
import scala.concurrent.{ Await, ExecutionContext }

class RelayFetchTest extends munit.FunSuite:

  import RelayFetch.injectTimeControl.*

  val p1 = PgnStr("""
[Event "SixDays Budapest June GMA"]
[BlackPlayerId "fixture:1141058"]

1. a4a5 { [%eval 0.16] [%clk 1:27:11] }
1... i7i6 { [%eval 0.5] [%clk 1:30:31] }
""")

  val p2 = PgnStr("""
[Event "SixDays Budapest June GMA"]
[TimeControl "5+3"]
[BlackPlayerId "fixture:1141058"]

1. a4a5 { [%eval 0.16] [%clk 1:27:11] }
1... i7i6 { [%eval 0.5] [%clk 1:30:31] }""")

  val tc = TournamentClock(LimitSeconds(15 * 60), IncrementSeconds(10))

  test("inject time control"):
    assertEquals(
      in(tc)(p1),
      PgnStr(s"""[TimeControl "15+10"]\n${p1}""")
    )
    assertEquals(in(tc)(p2), p2)

  given Mode = Mode.Prod
  def parseUrl(str: String) = lila.common.url.parse(str).toOption

  test("clean source urls"):
    assertEquals(
      cleanUrl("https://example.com/games.pgn"),
      parseUrl("https://example.com/games.pgn")
    )
    assertEquals(
      cleanUrl("http://example.com/games.pgn"),
      parseUrl("http://example.com/games.pgn")
    )

  test("clean source urls: reject non-https/http schemas"):
    assertEquals(
      cleanUrl("ftp://example.com/games.pgn"),
      None
    )

  test("clean source urls: abide blacklist"):
    assertEquals(
      cleanUrl("https://google.com/games.pgn"),
      None
    )

  test("clean source urls: allow chess.com"):
    assertEquals(
      cleanUrl("https://www.chess.com/events/v1/api/1234.pgn"),
      parseUrl("https://www.chess.com/events/v1/api/1234.pgn")
    )
    assertEquals(
      cleanUrl("https://api.chess.com/pub/1234.pgn"),
      parseUrl("https://api.chess.com/pub/1234.pgn")
    )
    assertEquals(
      cleanUrl("https://chess.com/events/v1/api/1234.pgn"),
      None
    )

  test("broadcast fetches only resolve public IPv4 and IPv6 destinations"):
    List(
      "127.0.0.1",
      "10.0.0.1",
      "169.254.1.1",
      "100.64.0.1",
      "192.168.1.1",
      "224.0.0.1",
      "::1",
      "fc00::1",
      "fe80::1",
      "2001:db8::1"
    ).foreach: host =>
      intercept[java.net.UnknownHostException](HttpClient.resolvePublic(host))
    List("1.1.1.1", "2606:4700:4700::1111").foreach: host =>
      assertEquals(HttpClient.resolvePublic(host), java.net.InetAddress.getByName(host))

  private given Executor = ExecutionContext.parasitic
  private given Sync.SourceDomains = new Sync.SourceDomains(NetDomain("Stage.Example.org:8443"))
  private val sourceId = RelayRoundId("Source01")

  test("community sources reject site aliases, subdomains, configured hosts and reserved upstream hosts"):
    List(
      "lixiangqi.com",
      "www.lixiangqi.com",
      "wiki.lixiangqi.com",
      "WWW.LIXIANGQI.COM.",
      "lixq.org",
      "foo.lixq.org",
      "xiangqipedia.org",
      "lixiangqi.org",
      "stage.example.org",
      "files.stage.example.org",
      "lichess.org",
      "www.lichess.org"
    ).foreach: host =>
      val source = s"https://$host/broadcast/-/-/Source01"
      assert(validateUpstreamUrl(source, canRelay = false).isLeft, host)
    List("otherlixiangqi.com", "lixiangqi.com.example.org", "example.org").foreach: host =>
      assert(validateUpstreamUrl(s"https://$host/games.pgn", canRelay = false).isRight)

  test("local broadcast paths resolve internally, including combined feeds and configured host ports"):
    val urls = List(
      "https://www.lixiangqi.com/broadcast/tour/round/Source01",
      "https://stage.example.org/api/broadcast/round/Source01.pgn",
      "https://lixq.org/broadcast/-/-/Source01.pgn"
    ).map: raw =>
      val url = validateUpstreamUrl(raw, canRelay = true).toOption.get
      val result = RelayFormat.resolve(url)(fail("local round triggered HTTP"))
      assertEquals(Await.result(result, 2.seconds), RelayFormat.Round(sourceId))
      url
    assertEquals(Sync.Upstream.Urls(urls).roundIds, List.fill(3)(sourceId))
    val external = parseUrl("https://example.org/broadcast/-/-/Source01").get
    assertEquals(Sync.Upstream.Url(external).roundId, None)
    val remote = RelayFormat.resolve(external)(fuccess(RelayFormat.SingleFile(external)))
    assertEquals(Await.result(remote, 2.seconds), RelayFormat.SingleFile(external))

  test("the configured site is indexed for updates while external round IDs stay external"):
    val local = parseUrl("https://stage.example.org/broadcast/-/-/Source01").get
    val external =
      validateUpstreamUrl("https://lichess.org/broadcast/-/-/Remote01", canRelay = true).toOption.get
    val parent = tour("Private1", NonEmptyList.one(UserId("alice")), Visibility.public)
    val round =
      source(parent).round.withSync(_.copy(upstream = Some(Sync.Upstream.Urls(List(local, external)))))
    val codec = BSONHandlers.roundHandler
    val doc = codec.writeTry(round).get
    import reactivemongo.api.bson.BSONDocument
    val upstream = doc.getAsOpt[BSONDocument]("sync").get.getAsOpt[BSONDocument]("upstream").get
    assertEquals(upstream.getAsOpt[List[String]]("roundIds"), Some(List(sourceId.value)))
    assertEquals(codec.readTry(doc).get.sync.upstream, round.sync.upstream)

  test("a stored invalid local source never falls through to external format detection"):
    List(
      "https://lixiangqi.com/games.pgn",
      "https://lixiangqi.org/broadcast/-/-/short",
      "https://stage.example.org:8443/broadcast/-/-/too-long-id",
      "https://wiki.lixiangqi.com/api/broadcast/round/bad.pgn"
    ).foreach: raw =>
      val url = parseUrl(raw).get
      val result = RelayFormat.resolve(url)(fail("invalid local source triggered HTTP"))
      intercept[LilaInvalid](Await.result(result, 2.seconds))

  private def tour(id: String, owners: NonEmptyList[UserId], visibility: Visibility) = RelayTour(
    id = RelayTourId(id),
    name = RelayTour.Name("Test broadcast"),
    info = RelayTour.Info(None, None, None, None, None, None, None, None, None),
    ownerIds = owners,
    createdAt = nowInstant,
    visibility = visibility,
    tier = None,
    active = true,
    live = None,
    syncedAt = None
  )

  private def source(tour: RelayTour) =
    RelayRound(
      id = sourceId,
      tourId = tour.id,
      name = RelayRound.Name("Round 1"),
      caption = None,
      sync = Sync(None, None, None, None, None, None, log = SyncLog.empty),
      startsAt = None,
      startedAt = None,
      finishedAt = None,
      createdAt = nowInstant,
      crowd = None
    ).withTour(tour)

  test("each destination must be authorized before reading chapters or cached games"):
    val alice = UserId("alice")
    val bob = UserId("bob")
    val shared = UserId("shared")
    val owner = NonEmptyList.of(alice, shared, UserId.broadcaster)
    val privateTour = tour("Private1", owner, Visibility.`private`)
    val other = tour("Other001", NonEmptyList.of(bob, UserId.broadcaster), Visibility.public)
    val coOwner = other.copy(ownerIds = NonEmptyList.of(bob, shared))
    var current = Option(source(privateTour.copy(visibility = Visibility.public)))
    var checks = 0
    var reads = 0
    def fetch(destination: RelayTour) =
      val result = RelayFetch.withAuthorizedSource(
        RelayFormat.Round(sourceId),
        destination,
        id =>
          assertEquals(id, sourceId)
          checks += 1
          fuccess(current)
      ):
        reads += 1
        fuccess("games")
      Await.result(result, 2.seconds)

    assertEquals(fetch(other), "games")
    current = Some(source(privateTour))
    intercept[LilaInvalid](fetch(other))
    assertEquals(fetch(coOwner), "games")
    intercept[LilaInvalid](fetch(other))
    current = None
    intercept[LilaInvalid](fetch(coOwner))
    assertEquals(checks, 5)
    assertEquals(reads, 2)

  test("show private source details only to authorized viewers of a permitted relay"):
    val alice = UserId("alice")
    val bob = UserId("bob")
    val shared = UserId("shared")
    val src = tour("Private1", NonEmptyList.of(alice, shared, UserId.broadcaster), Visibility.`private`)
    val other = tour("Other001", NonEmptyList.of(bob, UserId.broadcaster), Visibility.public)
    val linked = other.copy(ownerIds = NonEmptyList.of(bob, shared))
    assert(!src.canShowSourceTo(other, alice))
    assert(!src.canShowSourceTo(linked, bob))
    assert(src.canShowSourceTo(linked, shared))
    assert(src.canShowSourceTo(linked, alice))
    for visibility <- List(Visibility.public, Visibility.unlisted) do
      assert(src.copy(visibility = visibility).canShowSourceTo(other, bob))

  test("copy start times only from permitted rounds and look up destination owners only when needed"):
    val alice = UserId("alice")
    val bob = UserId("bob")
    val src = tour("Private1", NonEmptyList.of(alice, UserId.broadcaster), Visibility.`private`)
    val local = Sync.Upstream.Url(parseUrl("https://lixiangqi.com/broadcast/-/-/Source01").get)
    val start = RelayRound.Starts.At(nowInstant.plusSeconds(3600))
    val scheduled = source(src).round.copy(startsAt = start.some)
    val target = scheduled
      .copy(id = RelayRoundId("Target01"), tourId = RelayTourId("Other001"), startsAt = none)
      .withSync(_.copy(upstream = local.some))

    def copyFrom(from: Option[RelayRound.WithTour], owners: => Option[NonEmptyList[UserId]]) =
      Await.result(
        RelayApi.copyStart(
          target,
          id =>
            assertEquals(id, sourceId)
            fuccess(from)
        )(fuccess(owners)),
        2.seconds
      )

    def unexpected = fail("unnecessary destination lookup")
    assertEquals(copyFrom(none, unexpected), target)
    assertEquals(copyFrom(source(src).some, unexpected), target)
    val from = scheduled.withTour(src).some
    assertEquals(copyFrom(from, none), target)
    assertEquals(copyFrom(from, NonEmptyList.of(bob, UserId.broadcaster).some), target)
    val expected = target.copy(startsAt = start.some)
    assertEquals(copyFrom(from, NonEmptyList.of(bob, alice).some), expected)
    for visibility <- List(Visibility.public, Visibility.unlisted) do
      assertEquals(copyFrom(scheduled.withTour(src.copy(visibility = visibility)).some, unexpected), expected)
    for untouched <- List(expected, target.withSync(_.copy(upstream = none))) do
      val result = RelayApi.copyStart(untouched, _ => fail("unnecessary source lookup"))(unexpected)
      assertEquals(Await.result(result, 2.seconds), untouched)

  test("official target lookup limits results to visible tours before picking the highest tier"):
    import reactivemongo.api.bson.BSONDocument
    val alice = UserId("alice")
    val hidden = tour("Hidden01", NonEmptyList.one(alice), Visibility.`private`)
    assert(!hidden.canViewAs(none))
    assert(!hidden.canViewAs(UserId("bob").some))
    assert(hidden.canViewAs(alice.some))
    for visibility <- List(Visibility.public, Visibility.unlisted) do
      assert(hidden.copy(visibility = visibility).canViewAs(none))

    val official = BSONDocument("tour.tier" -> BSONDocument("$exists" -> true))
    val visible = BSONDocument("tour.visibility" -> BSONDocument("$in" -> List("public", "unlisted")))
    val open = hidden.copy(visibility = Visibility.public)
    assertEquals(RelayApi.visibleOfficialTarget(open, none), official ++ visible)
    val restricted = hidden.copy(ownerIds = NonEmptyList.of(alice, UserId.broadcaster))
    val shared = BSONDocument("tour.ownerIds" -> BSONDocument("$in" -> List("alice")))
    assertEquals(RelayApi.visibleOfficialTarget(restricted, none), official ++ shared ++ visible)
    val owner = BSONDocument("tour.ownerIds" -> "alice")
    assertEquals(
      RelayApi.visibleOfficialTarget(open, alice.some),
      official ++ BSONDocument("$or" -> List(visible, owner))
    )

  test("invited writers can retain the configured source but cannot introduce or combine restricted feeds"):
    import lila.core.user.{ Count, KidMode, Plan, User, UserEnabled }
    given Me = Me(
      User(
        id = UserId("writer"),
        username = UserName("writer"),
        count = Count(0, 0, 0, 0, 0),
        enabled = UserEnabled.Yes,
        roles = Nil,
        playTime = None,
        createdAt = nowInstant,
        seenAt = None,
        kid = KidMode.No,
        lang = None,
        plan = Plan(0, false, false, None),
        hasEmail = true
      )
    )
    val parent = tour("Private1", NonEmptyList.one(UserId("owner")), Visibility.`private`)
    val local = parseUrl("https://lixiangqi.com/broadcast/-/-/Source02").get
    val other = "https://lixq.org/broadcast/-/-/Source03"
    val remote = parseUrl("https://example.org/round.pgn").get
    val forms = new RelayRoundForm()
    def withSource(upstream: Sync.Upstream) =
      source(parent).round.withSync(_.copy(upstream = upstream.some))
    val round = withSource(Sync.Upstream.Url(local))
    val single = forms.edit(parent, round)
    val renamed = single.bind(single.data.updated("name", "Round two"))
    assertEquals(renamed.value.flatMap(_.upstream), round.sync.upstream)
    assert(single.bind(single.data.updated("syncUrl", other)).hasErrors)
    assert(single.bind(single.data.updated("syncSource", "urls")).hasErrors)
    assert(single.bind(single.data.updated("syncSource", "push")).value.exists(_.upstream.isEmpty))
    assert(!single.bind(single.data.updated("syncUrl", remote.toString)).hasErrors)
    val next = forms.create(parent.withRounds(List(round)))
    assert(next.bind(next.data).hasErrors)
    val combined = withSource(Sync.Upstream.Urls(List(local, remote)))
    val multiple = forms.edit(parent, combined)
    val unchanged = multiple.data.updated("syncUrls", s"$local\r\n$remote")
    assertEquals(multiple.bind(unchanged).value.flatMap(_.upstream), combined.sync.upstream)
    assert(multiple.bind(multiple.data.updated("syncUrls", s"$local\n$other")).hasErrors)
    assert(multiple.bind(multiple.data.updated("syncUrls", s"$remote\n$local")).hasErrors)
