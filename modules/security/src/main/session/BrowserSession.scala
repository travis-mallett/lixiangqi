package lila.security.session

import java.time.Instant
import java.time.temporal.ChronoUnit.DAYS
import reactivemongo.api.ReadPreference
import reactivemongo.api.bson.BSONDocument
import reactivemongo.api.bson.collection.BSONCollection
import scala.concurrent.{ ExecutionContext, Future }

/** Used by both Play and the socket gateway. The absolute deadline never slides. */
final case class BrowserSession(user: String, hasFp: Boolean, createdAt: Instant, lastSeen: Instant):
  def active(now: Instant, staff: Boolean): Boolean =
    now.isBefore(createdAt.plus(if staff then 60L else 90L, DAYS)) &&
      now.isBefore(lastSeen.plus(if staff then 30L else 60L, DAYS))

  def needsRefresh(now: Instant): Boolean = lastSeen.isBefore(now.minusSeconds(12 * 3600L))

  def refresh(coll: BSONCollection, id: String, now: Instant)(using ExecutionContext): Future[Boolean] =
    // A concurrent refresh must neither move the clock back nor reopen a closed session.
    coll.update
      .one(
        BSONDocument("_id" -> id, "user" -> user, "up" -> true, "createdAt" -> createdAt),
        BSONDocument("$max" -> BSONDocument("date" -> now))
      )
      .map(_.n > 0)

object BrowserSession:
  private val projection = Some(
    BSONDocument("_id" -> false, "user" -> true, "fp" -> true, "createdAt" -> true, "date" -> true)
  )

  def read(coll: BSONCollection, id: String)(using ExecutionContext): Future[Option[BrowserSession]] =
    val selector = BSONDocument("_id" -> id, "up" -> true)
    def load = coll.withReadPreference(ReadPreference.primary).find(selector, projection).one[BSONDocument]
    def decode(doc: BSONDocument) =
      for
        user <- doc.getAsOpt[String]("user")
        created <- doc.getAsOpt[Instant]("createdAt")
        date <- doc.getAsOpt[Instant]("date")
        session = BrowserSession(user, doc.contains("fp"), created, date)
        if session.active(Instant.now, staff = false)
      yield session
    load.flatMap:
      case Some(doc) if !doc.contains("createdAt") =>
        // Start both clocks on first use, even for a long-dormant browser. Re-read the
        // winning timestamps if HTTP and the socket handshake arrive together.
        val now = Instant.now
        coll.update
          .one(
            selector ++ BSONDocument("createdAt" -> BSONDocument("$exists" -> false)),
            BSONDocument("$set" -> BSONDocument("createdAt" -> now, "date" -> now))
          )
          .flatMap(_ => load.map(_.flatMap(decode)))
      case other => Future.successful(other.flatMap(decode))
