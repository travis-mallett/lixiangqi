package lila.threeKingdoms

import reactivemongo.api.bson.*
import lila.db.BSON
import lila.db.dsl.{ *, given }

private[lila] object BSONHandlers:
  given BSONHandler[Kingdom] =
    quickHandler[Kingdom]({ case BSONInteger(n) => Kingdom.values(n) }, k => BSONInteger(k.ordinal))
  given BSONHandler[Position] = quickHandler[Position](
    { case BSONString(s) => PositionCodec.read(s).fold(sys.error, identity) },
    p => BSONString(PositionCodec.write(p))
  )
  given BSONDocumentHandler[OpeningTime] = Macros.handler
  given BSONDocumentHandler[ClockConfig] = Macros.handler
  given BSONDocumentHandler[KingdomChallenge] = Macros.handler
  given BSONDocumentHandler[ClockState] = Macros.handler
  given BSONDocumentHandler[Seat] = Macros.handler
  given BSONDocumentReader[GamePreview] = Macros.reader
  given BSONDocumentHandler[RecordedAction] = Macros.handler
  given BSON[KingdomGame] with
    def reads(r: BSON.Reader) = KingdomGame(
      r.get[GameId]("_id"),
      r.get[Vector[Seat]]("seats"),
      r.get[Position]("initial"),
      r.get[Position]("position"),
      r.get[ClockState]("clock"),
      r.date("createdAt"),
      r.date("movedAt"),
      r.int("revision"),
      r.get[Vector[RecordedAction]]("events"),
      r.str("source"),
      r.getO[TourId]("tournamentId"),
      r.get[Set[Kingdom]]("drawOffers"),
      r.get[Set[Kingdom]]("takebackOffers"),
      r.bool("settled"),
      r.boolD("assisted"),
      r.intD("integrityVersion"),
      r.boolD("aborted")
    )
    def writes(w: BSON.Writer, g: KingdomGame) = $doc(
      "_id" -> g.id,
      "seats" -> g.seats,
      "users" -> g.userIds,
      "initial" -> g.initial,
      "position" -> g.position,
      "clock" -> g.clock,
      "createdAt" -> g.createdAt,
      "movedAt" -> g.movedAt,
      "revision" -> g.revision,
      "events" -> g.events,
      "source" -> g.source,
      "tournamentId" -> g.tournamentId,
      "drawOffers" -> g.drawOffers,
      "takebackOffers" -> g.takebackOffers,
      "settled" -> g.settled,
      "assisted" -> g.assisted,
      "integrityVersion" -> g.integrityVersion,
      "finished" -> g.position.finished,
      "aborted" -> g.aborted,
      "unattendedDuel" -> g.unattendedDuel,
      "deadline" -> g.deadline,
      "playingUsers" -> g.userIds.filter(id =>
        !g.position.finished && g.playerOf(id).exists(g.position.active.contains)
      ),
      "winners" -> g.userIds.filter(id => g.playerOf(id).flatMap(g.placement).contains(1d)),
      "losers" -> g.position.eliminated
        .filterNot(_ => g.aborted)
        .flatMap(e => g.seats(e.player.ordinal).userId),
      "draws" -> g.userIds.filter(id =>
        !g.aborted && g.position.ending.exists(_.draw) && g.playerOf(id).exists(g.position.active.contains)
      )
    )
