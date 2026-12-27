package lila.threeKingdoms

import java.nio.charset.StandardCharsets.UTF_8
import java.security.MessageDigest
import java.util.HexFormat
import play.api.libs.json.{ JsError, JsResult, JsSuccess, Json, Reads }

/** A validated guest result has no public identity until the server allocates one. */
final class LocalCompletion private (
    submission: Option[LocalCompletion.Submission],
    val receipt: Option[String],
    build: GameId => KingdomGame
):
  private[threeKingdoms] def allocate(): KingdomGame =
    val id = GameId(scalalib.SecureRandom.nextString(GameId.size))
    if submission.exists(_.nonce == id.value) then allocate() else build(id)

object LocalCompletion:
  final case class Submission(nonce: String, scope: String)
  val source = "local-completion"
  // Allow all 1,500 compact events including millisecond timestamps and three clock balances.
  val maxBytes = 144 * 1024

  private val clockReads = lila.common.Json.boundedVectorReads[Long](3)
  private given Reads[RecordedAction] = Reads: json =>
    for
      action <- (json \ "action").validate[String].filter(JsError("Invalid action"))(_.length <= 80)
      color <- (json \ "actor").validate[String]
      actor <- Kingdom.fromKey(color).fold[JsResult[Kingdom]](JsError("Invalid actor"))(JsSuccess(_))
      at <- (json \ "at").validate[Long]
      clocks <- (json \ "clocks").validate[Vector[Long]](using clockReads)
    yield RecordedAction(action, actor, at, clocks)

  val eventsReads: Reads[Vector[RecordedAction]] = lila.common.Json.boundedVectorReads(Rules.maxPlies)

  def apply(
      guest: Kingdom,
      level: Int,
      config: ClockConfig,
      events: Vector[RecordedAction],
      now: Long,
      elapsed: Long = 0,
      submission: Option[Submission] = None
  ): Either[String, LocalCompletion] =
    val valid =
      level >= 1 && level <= lila.xiangqi.GameVariant.ThreeKingdoms.maxBotLevel && elapsed >= 0 && elapsed <= config.initialSeconds.toLong * 1000 &&
        events.nonEmpty && events.size <= Rules.maxPlies &&
        events.forall(e =>
          e.at >= 0 && e.at <= now + 5 * 60 * 1000 && e.clocks.size == 3 &&
            e.clocks.forall(n => n >= 0 && n <= config.initialSeconds.toLong * 1000)
        ) &&
        events.map(_.at) == events.map(_.at).sorted
    for
      _ <- Either.cond(valid, (), "invalidRequest")
      position <- KingdomGame.replay(Position.initial, events)
      _ <- Either.cond(
        position.active.size == 2 && !position.active.contains(guest) && !position.finished,
        (),
        "invalidRequest"
      )
    yield
      // Include all client inputs and omit server time so a retry reproduces its receipt.
      val receipt = submission.map: s =>
        val data = Json.arr(
          s.scope,
          s.nonce,
          guest.key,
          level,
          config.initialSeconds,
          config.moveSeconds,
          elapsed,
          events.map(e => Json.arr(e.action, e.actor.key, e.at, e.clocks))
        )
        HexFormat
          .of()
          .formatHex(MessageDigest.getInstance("SHA-256").digest(Json.stringify(data).getBytes(UTF_8)))
      new LocalCompletion(
        submission,
        receipt,
        id =>
          KingdomGame(
            id,
            Kingdom.values.toVector.map(k =>
              if k == guest then Seat(None, None, guest = true)
              else Seat(None, Some(level))
            ),
            Position.initial,
            position,
            ClockState(events.last.clocks, now - elapsed, config),
            java.time.Instant.ofEpochMilli(events.head.at),
            java.time.Instant.ofEpochMilli(now),
            revision = events.size,
            events = events,
            source = LocalCompletion.source
          ).finishComputerDuel(now)
      )
