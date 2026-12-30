package lila.timeline

import reactivemongo.api.bson.*

import lila.db.dsl.{ *, given }

final class EntryApi(coll: Coll, userMax: Max, teamApi: lila.core.team.TeamApi)(using Executor):

  import Entry.given

  private val projection = $doc("users" -> false).some

  def userEntries(userId: UserId): Fu[Vector[Entry]] =
    userEntries(userId, userMax, since = none)

  def moreUserEntries(userId: UserId, nb: Max, since: Option[Instant]): Fu[Vector[Entry]] =
    userEntries(userId, nb, since)

  def mobileEntries(userId: UserId, page: Int): Fu[EntryApi.MobilePage] =
    coll
      .find($doc("users" -> userId, "date".$gt(nowInstant.minusWeeks(2))), projection)
      .sort($doc("date" -> -1, "_id" -> -1))
      .skip((page - 1) * EntryApi.pageSize)
      .cursor[Entry](ReadPref.sec)
      .vector(EntryApi.pageSize + 1)
      .flatMap(found => EntryApi.mobilePage(found, page)(publicEntries))

  private def userEntries(userId: UserId, max: Max, since: Option[Instant]): Fu[Vector[Entry]] =
    (max > 0).so:
      coll
        .find(
          $doc(
            "users" -> userId,
            "date".$gt(since.getOrElse(nowInstant.minusWeeks(2)))
          ),
          projection
        )
        .sort($sort.desc("date"))
        .cursor[Entry](ReadPref.sec)
        .vector(max.value)
        .flatMap(publicEntries)

  // An existing announcement can outlive a change to the team's visibility.
  private def publicEntries(entries: Vector[Entry]): Fu[Vector[Entry]] =
    def joinedTeam(entry: Entry) = entry.decode.collect:
      case lila.core.timeline.TeamJoin(_, id) => id
    teamApi
      .filterHideMembers(entries.flatMap(joinedTeam).distinct)
      .map: hidden =>
        entries.filterNot(entry => joinedTeam(entry).exists(hidden))

  def channelUserIdRecentExists(channel: String, userId: UserId): Fu[Boolean] =
    coll.secondary.exists:
      $doc(
        "users" -> userId,
        "chan" -> channel,
        "date".$gt(nowInstant.minusDays(7))
      )

  private[timeline] def insert(e: Entry.ForUsers) =
    coll.insert.one(bsonWriteObjTry(e.entry).get ++ $doc("users" -> e.userIds)).void

  // can't remove from capped collection,
  // so we set a date in the past instead.
  private[timeline] def removeRecentFollowsBy(userId: UserId): Funit =
    coll.update
      .one(
        $doc("typ" -> "follow", "data.u1" -> userId, "date".$gt(nowInstant.minusHours(1))),
        $set("date" -> nowInstant.minusDays(365)),
        multi = true
      )
      .void

object EntryApi:
  private val pageSize = 20
  val maxPage = 50
  case class MobilePage(entries: Vector[Entry], nextPage: Option[Int])

  // Offsets count stored rows. A private join may shorten a page, but never
  // consume the first row of the next page or hide the continuation.
  private[timeline] def mobilePage(found: Vector[Entry], page: Int)(
      visible: Vector[Entry] => Fu[Vector[Entry]]
  )(using Executor): Fu[MobilePage] =
    val next = Option.when(found.size > pageSize && page < maxPage)(page + 1)
    visible(found.take(pageSize)).map(MobilePage(_, next))
