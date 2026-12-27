package lila.relay

import lila.xiangqi.Xiangqi.BySide

import io.mola.galimatias.URL
import chess.Rated
import play.api.Mode
import play.api.data.*
import play.api.data.Forms.*
import play.api.data.format.Formatter
import scalalib.model.Seconds
import lila.common.Form.{
  cleanText,
  cleanNonEmptyText,
  formatter,
  into,
  stringIn,
  LocalDateTimeOrTimestamp,
  partial
}
import lila.core.perm.Granter
import lila.relay.RelayRound.Sync
import lila.relay.RelayRound.Sync.Upstream
import lila.relay.RelayRound.Sync.url.*

final class RelayRoundForm(using Mode, Sync.SourceDomains):

  import RelayRoundForm.*

  private given (using Me): Formatter[Upstream.Url] =
    formatter.stringTryFormatter(
      str => validateUpstreamUrl(str, Granter(_.Relay)).map(Upstream.Url.apply),
      _.url.toString
    )

  private given (using Me): Formatter[Upstream.Urls] = formatter.stringTryFormatter(
    _.linesIterator.toList
      .map(_.trim)
      .filter(_.nonEmpty)
      .traverse(validateUpstreamUrl(_, Granter(_.Relay)))
      .map(_.distinct)
      .map(Upstream.Urls.apply),
    _.urls.mkString("\n")
  )

  private def toIdList[Id](s: String, max: Max, f: String => Option[Id]): Either[String, List[Id]] =
    s.replace(",", " ")
      .split(' ')
      .toList
      .map(_.trim)
      .filter(_.nonEmpty)
      .distinct
      .traverse(i => f(i).toRight(s"Invalid: $i"))
      .filterOrElse(_.sizeIs <= max.value, s"Max: $max")

  private given Formatter[Upstream.Ids] = formatter.stringTryFormatter(
    s => toIdList(s, RelayFetch.maxChaptersToShow, GameId.from).map(Upstream.Ids.apply),
    _.ids.mkString(" ")
  )
  private given Formatter[Upstream.Users] = formatter.stringTryFormatter(
    s =>
      toIdList(s, Max(100), UserStr.read)
        .filterOrElse(_.sizeIs >= 2, s"Min users: 2")
        .map(Upstream.Users.apply),
    _.users.mkString(" ")
  )

  // An invited editor may keep a restricted source that was already configured. The single URL
  // is also prefilled in the inactive multiple-URL field. It cannot be activated as a new source.
  private def sourceInput[A](saved: Option[Data], kind: String, read: Data => Option[A])(using
      fmt: Formatter[A]
  ): Mapping[A] =
    saved.flatMap(read) match
      case None => of[A]
      case Some(existing) =>
        of[A](using
          new Formatter[A]:
            def bind(key: String, fields: Map[String, String]) =
              val selected = fields.get("syncSource").filter(_.nonEmpty).forall(_ == kind)
              val unchanged = fields.get(key).map(_.replace("\r\n", "\n")) == unbind(key, existing).get(key)
              if unchanged && (!selected || saved.flatMap(_.syncSource).contains(kind)) then Right(existing)
              else fmt.bind(key, fields)
            def unbind(key: String, value: A) = fmt.unbind(key, value)
        )

  private def roundMapping(tour: RelayTour, saved: Option[Data] = none)(using Me): Mapping[Data] =
    import RelayRound.{ CustomPoints, CustomScoring }
    val customPointMapping: Mapping[CustomPoints] =
      bigDecimal(5, 2)
        .transform(
          bd => CustomPoints(bd.setScale(2, BigDecimal.RoundingMode.HALF_DOWN).toFloat),
          p => BigDecimal.decimal(p.value.toDouble).setScale(2, BigDecimal.RoundingMode.HALF_DOWN)
        )
        .verifying("validation:mustBeBetween0And10", p => p.value >= 0 && p.value <= 10)
    val customScoringMapping: Mapping[CustomScoring] =
      mapping("win" -> customPointMapping, "draw" -> customPointMapping)(CustomScoring.apply)(unapply)
    mapping(
      "name" -> cleanText(minLength = 3, maxLength = 80).into[RelayRound.Name],
      "caption" -> optional(cleanText(minLength = 3, maxLength = 80).into[RelayRound.Caption]),
      "syncSource" -> optional(stringIn(sourceTypes._1F.toSet)),
      "syncUrl" -> optional(sourceInput(saved, "url", _.syncUrl)),
      "syncUrls" -> optional(sourceInput(saved, "urls", _.syncUrls)),
      "syncIds" -> optional(of[Upstream.Ids]),
      "syncUsers" -> optional(of[Upstream.Users]),
      "startsAt" -> optional(LocalDateTimeOrTimestamp(tour.info.timeZoneOrDefault).mapping),
      "startsAfterPrevious" -> optional(boolean),
      "status" -> optional:
        text.partial[Data.Status](_.toString):
          case ok: Data.Status => ok,
      "period" -> optional(number(min = 2, max = 60).into[Seconds]),
      "delay" -> optional(number(min = 0, max = RelayDelay.maxSeconds.value).into[Seconds]),
      "onlyRound" -> optional(cleanNonEmptyText(maxLength = 50)),
      "slices" -> optional:
        nonEmptyText.transform[List[RelayGame.Slice]](RelayGame.Slices.parse, RelayGame.Slices.show)
      ,
      "reorder" -> optional(nonEmptyText.into[RelayGame.ReorderNames]),
      "rated" -> optional(boolean.into[Rated]),
      "customScoring" -> optional(
        mapping("red" -> customScoringMapping, "black" -> customScoringMapping)(BySide.apply)(unapply)
      ),
      "teamCustomScoring" -> optional(customScoringMapping),
      "ratingCategoryOverride" -> optional(RelayTourForm.ratingCategoryMapping)
    )(Data.apply)(unapply)

  def create(trs: RelayTour.WithRounds)(using Me) = Form(
    roundMapping(trs.tour)
      .verifying(
        lila.common.Form.localizedError[Data]("validation:tooManyBroadcastRounds", RelayTour.maxRelays.value)(
          _ => trs.rounds.sizeIs < RelayTour.maxRelays.value
        )
      )
  ).fill(fillFromPrevRounds(trs.rounds))

  def edit(t: RelayTour, r: RelayRound)(using Me) =
    val current = Data.make(r)
    val saved = Option.when(
      !Granter(_.Relay) && current.syncUrls.exists(_.urls.exists(summon[Sync.SourceDomains].requiresRelay))
    )(current)
    Form(
      roundMapping(t, saved)
        .verifying(
          "validation:theRoundSourceCannotBeItself",
          d => d.upstream.forall(!_.roundIds.contains(r.id))
        )
    ).fill(current)

object RelayRoundForm:

  val sourceTypes = List(
    "push" -> "Broadcaster App",
    "url" -> "Single PGN URL",
    "urls" -> "Combine several PGN URLs",
    "ids" -> "Lixiangqi game IDs",
    "users" -> "Lixiangqi usernames"
  )

  private val roundNumberRegex = """(.*[^\d])(\d{1,2})([^\d]*)""".r
  private val roundNumberIn: String => Option[Int] =
    case roundNumberRegex(_, n, _) => n.toIntOption
    case _ => none

  def fillFromPrevRounds(rounds: List[RelayRound]): Data =
    val prevs: Option[(RelayRound, RelayRound)] = rounds.reverse match
      case a :: b :: _ => (a, b).some
      case _ => none
    val prev: Option[RelayRound] = rounds.lastOption
    def replaceRoundNumber(s: String, n: Int): String =
      roundNumberRegex.replaceAllIn(s, m => s"${m.group(1)}${n}${m.group(3)}")
    val prevNumber: Option[Int] = prev.flatMap(p => roundNumberIn(p.name.value))
    val nextNumber = (prevNumber | rounds.size) + 1
    val guessName = for
      n <- prevNumber
      if prevs._2F
        .forall: old =>
          roundNumberIn(old.name.value).contains(n - 1)
      p <- prev
    yield replaceRoundNumber(p.name.value, nextNumber)
    val guessStartsAtTime = for
      (prev, old) <- prevs
      prevDate <- prev.startsAtTime
      oldDate <- old.startsAtTime
      delta = prevDate.toEpochMilli - oldDate.toEpochMilli
    yield prevDate.plusMillis(delta)
    val nextUrl: Option[URL] = for
      p <- prev
      up <- p.sync.upstream
      lcc = up.lcc.filter(lcc => prevNumber.contains(lcc.round))
      nextLcc = lcc.map(_.copy(round = nextNumber).pageUrl)
      next <- nextLcc.orElse(up.asUrl)
    yield next
    Data(
      name = RelayRound.Name(guessName | s"Round ${nextNumber}"),
      caption = prev.flatMap(_.caption),
      syncSource = prev.map(Data.make).flatMap(_.syncSource),
      syncUrl = nextUrl.map(Upstream.Url.apply),
      startsAt = guessStartsAtTime,
      startsAfterPrevious = prev.exists(_.startsAfterPrevious).option(true),
      period = prev.flatMap(_.sync.period),
      delay = prev.flatMap(_.sync.delay),
      onlyRound = prev.flatMap(_.sync.onlyRound).map(_.map(_ + 1)).map(Sync.OnlyRound.toString),
      slices = prev.flatMap(_.sync.slices),
      rated = prev.map(_.rated),
      customScoring = prev.flatMap(_.customScoring),
      teamCustomScoring = prev.flatMap(_.teamCustomScoring),
      ratingCategoryOverride = prev.flatMap(_.ratingCategoryOverride)
    )

  case class GameIds(ids: List[GameId])

  private[relay] def cleanUrl(source: String)(using mode: Mode): Option[URL] =
    for
      url <- lila.common.url.parse(source).toOption
      if url.scheme == "http" || url.scheme == "https"
      host <- Option(url.host)
      if !host.toString.matches("[0-9.]+") && !host.toString.contains(":") ||
        scala.util.Try(HttpClient.resolvePublic(host.toString)).isSuccess
      // prevent common mistakes (not for security)
      if mode.notProd || !blocklist.exists(isDomainOrSubdomain(host, _))
      if !isDomainOrSubdomain(host, "chess.com") ||
        url.toString.startsWith("https://api.chess.com/pub") ||
        url.toString.startsWith("https://www.chess.com/events/v1/api")
      if !isDomainOrSubdomain(host, "chess-results.com") ||
        """\bchess-results\.com/livepartien/.+/games\.pgn$""".r.unanchored.matches(url.toString)
    yield url

  private[relay] def validateUpstreamUrl(s: String, canRelay: Boolean)(using
      mode: Mode,
      domains: Sync.SourceDomains
  ): Either[String, URL] =
    for
      url <- cleanUrl(s).toRight("Invalid source URL")
      url <- if !validSourcePort(url) then Left("The source URL cannot specify a port") else Right(url)
      url <-
        if url.looksLikeLcc && !url.lcc.isDefined
        then Left("LCC URLs must end with /{round-number}, e.g. /5 for round 5")
        else Right(url)
      _ <- Either.cond(canRelay || !domains.requiresRelay(url), (), "Invalid source URL")
      _ <- Either.cond(!domains.isLocal(url) || domains.roundId(url).isDefined, (), "Invalid source URL")
    yield url

  private val validPorts = Set(-1, 80, 443, 8080, 8491)
  private def validSourcePort(url: URL)(using mode: Mode): Boolean = mode.notProd || validPorts(url.port)

  private val blocklist = List(
    "localhost",
    "127.0.0.1",
    "0.0.0.0",
    "[::1]",
    "[::]",
    "twitch.tv",
    "twitch.com",
    "youtube.com",
    "youtu.be",
    "google.com",
    "vk.com",
    "chessgames.com",
    "zoom.us",
    "facebook.com",
    "herokuapp.com"
  )

  case class Data(
      name: RelayRound.Name,
      caption: Option[RelayRound.Caption],
      syncSource: Option[String],
      syncUrl: Option[Upstream.Url] = None,
      syncUrls: Option[Upstream.Urls] = None,
      syncIds: Option[Upstream.Ids] = None,
      syncUsers: Option[Upstream.Users] = None,
      startsAt: Option[Instant] = None,
      startsAfterPrevious: Option[Boolean] = None,
      status: Option[Data.Status] = None,
      period: Option[Seconds] = None,
      delay: Option[Seconds] = None,
      onlyRound: Option[String] = None,
      slices: Option[List[RelayGame.Slice]] = None,
      reorder: Option[RelayGame.ReorderNames] = None,
      rated: Option[Rated] = None,
      customScoring: Option[BySide[RelayRound.CustomScoring]] = None,
      teamCustomScoring: Option[RelayRound.CustomScoring] = None,
      ratingCategoryOverride: Option[lila.core.playerDirectory.RatingCategory] = None
  ):
    def upstream: Option[Upstream] = syncSource.match
      case None => syncUrl.orElse(syncUrls).orElse(syncIds).orElse(syncUsers)
      case Some("url") => syncUrl
      case Some("urls") => syncUrls
      case Some("ids") => syncIds
      case Some("users") => syncUsers
      case _ => None

    private def relayStartsAt: Option[RelayRound.Starts] = startsAt
      .map(RelayRound.Starts.At(_))
      .orElse((~startsAfterPrevious).option(RelayRound.Starts.AfterPrevious))

    def update(official: Boolean)(round: RelayRound)(using Me) =
      val sync = makeSync(round.sync.some)
      round.copy(
        name = name,
        caption = if Granter(_.StudyAdmin) then caption else round.caption,
        sync = if round.sync.playing then sync.play(official) else sync,
        startsAt = relayStartsAt,
        startedAt = status.fold(round.startedAt):
          case "new" => none
          case _ => round.startedAt.orElse(nowInstant.some),
        finishedAt = status.has("finished").option(round.finishedAt.|(nowInstant)),
        rated = rated | Rated.No,
        customScoring = customScoring,
        teamCustomScoring = teamCustomScoring,
        ratingCategoryOverride = ratingCategoryOverride
      )

    private def makeSync(prev: Option[RelayRound.Sync])(using Me): Sync =
      RelayRound.Sync(
        upstream = upstream,
        until = none,
        nextAt = none,
        period = if Granter(_.StudyAdmin) then period else prev.flatMap(_.period),
        delay = delay,
        onlyRound = onlyRound.ifFalse(upstream.exists(_.isInternal)).map(Sync.OnlyRound.parse),
        slices = slices,
        reorder = reorder,
        log = SyncLog.empty
      )

    def make(tour: RelayTour)(using Me) =
      RelayRound(
        id = RelayRound.makeId,
        tourId = tour.id,
        name = name,
        caption = Granter(_.StudyAdmin).so(caption),
        sync = makeSync(none),
        createdAt = nowInstant,
        crowd = none,
        startsAt = relayStartsAt,
        startedAt = if status.has("new") then none else nowInstant.some,
        finishedAt = status.has("finished").option(nowInstant),
        rated = rated | Rated.No,
        customScoring = customScoring,
        teamCustomScoring = teamCustomScoring,
        ratingCategoryOverride = ratingCategoryOverride
      )

  object Data:

    type Status = "new" | "started" | "finished"

    def make(round: RelayRound) =
      Data(
        name = round.name,
        caption = round.caption,
        syncSource = round.sync.upstream
          .fold("push"):
            case _: Upstream.Url => "url"
            case _: Upstream.Urls => "urls"
            case _: Upstream.Ids => "ids"
            case _: Upstream.Users => "users"
          .some,
        syncUrl = round.sync.upstream.collect:
          case url: Upstream.Url => url,
        syncUrls = round.sync.upstream.collect:
          case url: Upstream.Url => Upstream.Urls(List(url.url))
          case urls: Upstream.Urls => urls,
        syncIds = round.sync.upstream.collect:
          case ids: Upstream.Ids => ids,
        syncUsers = round.sync.upstream.collect:
          case users: Upstream.Users => users,
        startsAt = round.startsAtTime,
        startsAfterPrevious = round.startsAfterPrevious.option(true),
        status = some:
          if round.isFinished then "finished"
          else if round.hasStarted then "started"
          else "new"
        ,
        period = round.sync.period,
        onlyRound = round.sync.onlyRound.map(Sync.OnlyRound.toString),
        slices = round.sync.slices,
        reorder = round.sync.reorder,
        delay = round.sync.delay,
        rated = round.rated.some,
        customScoring = round.customScoring,
        teamCustomScoring = round.teamCustomScoring,
        ratingCategoryOverride = round.ratingCategoryOverride
      )
